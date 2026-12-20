"""Small deterministic tests. Each assertion isolates one classroom claim."""
import unittest
from io import BytesIO
import numpy as np
from modules.svd_compression import (decompose, truncate, reconstruct, energies,
                                     energy_rank, pack, unpack, presets)
from modules.image_processing import read_image, encode
from modules.quality_metrics import storage, quality
from modules.vector_analysis import matrix_lab
from modules.recommendation import recommend
from modules.studio import Studio


class TestCompression(unittest.TestCase):
    def setUp(self):
        self.a = np.array([[[100,20,0],[20,100,0],[0,0,30]]], dtype=np.uint8)
        self.f = decompose(self.a)

    def test_known_spectrum(self):
        np.testing.assert_allclose(self.f[1][0], [120,80,30])

    def test_worked_example(self):
        for k, err in enumerate([np.sqrt(7300),30,0], 1):
            b = reconstruct(truncate(self.f, k))
            self.assertAlmostEqual(np.linalg.norm(self.a.astype(float)-b), err, 6)

    def test_squared_energy(self):
        s = np.array([[4,3],[0,0]], float)
        np.testing.assert_allclose(energies(s), [.64,1])
        self.assertEqual(energy_rank(energies(s), 80), 2)
        self.assertEqual(energy_rank(energies(s), 64), 1)

    def test_zero_signal(self):
        f = decompose(np.zeros((1,3,4), dtype=np.uint8))
        np.testing.assert_equal(energies(f[1]), 1)
        self.assertEqual(energy_rank(energies(f[1]),99), 1)
        self.assertEqual(reconstruct(truncate(f, 1)).sum(),0)

    def test_rank_tolerance_and_span(self):
        res = matrix_lab([[1,2],[2,4+1e-15]], [2,-1],1)
        self.assertFalse(res["independent"])
        self.assertEqual(res["rank"],1)
        q = np.array(res["basis"])
        np.testing.assert_allclose(q.T @ q, np.eye(1))
        np.testing.assert_allclose(res["combo"], [0,0], atol=1e-13)
        self.assertEqual(matrix_lab([[0,0]], [1,1],1)["rank"],0)

    def test_validation(self):
        for k in (0,4,1.2,-2):
            with self.assertRaises(ValueError):
                truncate(self.f,k)
        with self.assertRaises(ValueError):
            matrix_lab([[1],[2]], [1,2],1)
        with self.assertRaises(OSError):
            read_image(b"not an image", "x.jpg")

    def test_clipping(self):
        b = reconstruct((np.array([[[1.],[-1.]]]),np.array([[300.]]),np.array([[[1.]]])))
        np.testing.assert_equal(b, [[[255],[0]]])

    def test_rgb_roundtrip(self):
        a = np.random.default_rng(17).integers(0,256,(3,10,12),dtype=np.uint8)
        f = decompose(a)
        b = reconstruct(truncate(f,10))
        np.testing.assert_array_equal(a,b)
        self.assertEqual(quality(a,b)["ssim"],1.)
        self.assertIsNone(quality(a,b)["psnr"])
        for fmt in ("PNG","JPEG"):
            img, shape, _ = read_image(encode(a, fmt),"img")
            self.assertEqual(shape,(12,10))
            self.assertEqual(a.shape,img.shape)

    def test_tiny_gray(self):
        for n in [1,2,3]:
            a = np.zeros((1,n,n),np.uint8)
            self.assertAlmostEqual(quality(a,a)["ssim"],1)
            self.assertEqual(quality(a,a+1)["mse"],1)
            self.assertEqual(presets(n)["Balanced"],1)

    def test_storage(self):
        a = np.zeros((3,50,100),np.uint8)
        p = storage(a,5)
        self.assertEqual(p["count"],2265)
        self.assertEqual(p["raw"],15000)
        self.assertEqual(p["factors"],9060)
        self.assertAlmostEqual(p["ratio"],15000/2265)
        self.assertLess(storage(a,50)["reduction"],0)
        self.assertLess(storage(a,10)["byteReduction"],0)

    def test_factor_archive(self):
        f = truncate(self.f,2)
        data = pack(f)
        self.assertEqual(sum(x.nbytes for x in f),storage(self.a,2)["factors"])
        np.testing.assert_equal(reconstruct(unpack(data)),reconstruct(f))
        image, _, k = read_image(data, "test.npz")
        self.assertEqual(k,2)
        np.testing.assert_equal(image,reconstruct(f))

    def test_reject_foreign_archive(self):
        out = BytesIO()
        np.savez(out, junk=self.a)
        with self.assertRaises(ValueError):
            unpack(out.getvalue())

    def test_recommendation(self):
        curve = np.linspace(.1,1,10)
        check = lambda k:dict(psnr=20+k,ssim=k/10)
        k,_ = recommend((1,10,10),curve,30,.5,1,25,.6,check)
        self.assertEqual(k,6)
        with self.assertRaises(ValueError):
            recommend((1,10,10),curve,95,2,1,20,.5,check)

    def test_session_reuse(self):
        calls=[]
        def spy(a):
            calls.append(1)
            return decompose(a)
        x = Studio(encode(self.a),"test.png",spy)
        x.select("Manual",2)
        x.select("Auto energy",1,95)
        self.assertEqual(calls,[1])
        self.assertEqual(x.k,2)
        self.assertEqual(x.current["factors"],56)


if __name__ == "__main__":
    unittest.main()
