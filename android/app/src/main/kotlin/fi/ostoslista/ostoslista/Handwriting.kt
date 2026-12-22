package fi.ostoslista.ostoslista

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Rect
import android.media.ExifInterface
import java.nio.FloatBuffer
import kotlin.math.*

/** Local PaddleOCR inference. Called serially on a worker, never the platform thread. */
internal class Handwriting(private val assets: AssetManager) {
    private val env = OrtEnvironment.getEnvironment()
    private fun lines(name: String) = assets.open("recognition/$name").bufferedReader().use { it.readLines() }
    private val symbols = listOf("") + lines("chars.txt") + " "
    private val words = lines("words.txt").filter { it.isNotBlank() }
    private fun model(name: String): OrtSession {
        val bytes = assets.open("recognition/$name.onnx").use { it.readBytes() }
        return OrtSession.SessionOptions().use {
            it.setIntraOpNumThreads(2)
            it.setInterOpNumThreads(1)
            it.setMemoryPatternOptimization(false)
            it.setCPUArenaAllocator(false)
            env.createSession(bytes, it)
        }
    }

    private fun decode(bytes: ByteArray): Bitmap {
        val options = BitmapFactory.Options().apply {
            inJustDecodeBounds = true
            // The decoder treats zero as one, but our sampling arithmetic needs a positive divisor.
            inSampleSize = 1
        }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        require(options.outWidth > 0 && options.outHeight > 0)
        while (max(options.outWidth, options.outHeight) / options.inSampleSize > 3200) {
            options.inSampleSize *= 2
        }
        options.inJustDecodeBounds = false
        val image = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options))
        val orientation = runCatching {
            bytes.inputStream().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }
        }.getOrDefault(1)
        val rotation = when (orientation) {
            3, 4 -> 180f
            5, 6 -> 90f
            7, 8 -> -90f
            else -> 0f
        }
        val transform = Matrix().apply {
            postRotate(rotation)
            if (orientation in listOf(2, 4, 5, 7)) postScale(-1f, 1f)
        }
        return Bitmap.createBitmap(image, 0, 0, image.width, image.height, transform, true)
    }

    // Both models take normalized planar BGR. The recognizer pads short words with zeros.
    private fun infer(session: OrtSession, image: Bitmap, width: Int, height: Int,
                      stride: Int = width, boost: Boolean = false): FloatArray {
        val scaled = Bitmap.createScaledBitmap(image, width, height, true)
        val pixels = IntArray(width * height)
        scaled.getPixels(pixels, 0, width, 0, 0, width, height)
        if (scaled !== image) scaled.recycle()
        val plane = stride * height
        val data = FloatArray(plane * 3)
        for (i in pixels.indices) {
            val p = pixels[i]
            val at = i / width * stride + i % width
            val b = p and 255
            val g = (p shr 8) and 255
            val r = (p shr 16) and 255
            if (boost) {
                val ink = max((b - r - 12) * 6, (160 - g) * 3).coerceIn(0, 255)
                for (j in 0..2) data[at + j * plane] = 1f - ink / 127.5f
            } else {
                data[at] = b / 127.5f - 1f
                data[at + plane] = g / 127.5f - 1f
                data[at + 2 * plane] = r / 127.5f - 1f
            }
        }
        val shape = longArrayOf(1, 3, height.toLong(), stride.toLong())
        OnnxTensor.createTensor(env, FloatBuffer.wrap(data), shape).use { tensor ->
            session.run(mapOf(session.inputNames.first() to tensor)).use { output ->
                val buffer = (output[0] as OnnxTensor).floatBuffer
                return FloatArray(buffer.remaining()).also { buffer.get(it) }
            }
        }
    }

    // DB produces a probability map of shrunken text regions. Grow each component
    // back to a crop in the original photograph, preserving gaps between columns.
    private fun boxes(image: Bitmap): List<Rect> {
        val scale = min(1.0, 1536.0 / max(image.width, image.height))
        fun side(n: Int) = max(1, (n * scale / 32).roundToInt()) * 32
        val w = side(image.width)
        val h = side(image.height)
        val scores = model("detect").use { infer(it, image, w, h) }
        require(scores.size == w * h)
        val queue = IntArray(scores.size)
        val found = mutableListOf<Rect>()
        for (start in scores.indices) {
            if (scores[start] < .30f) continue
            var head = 0
            var tail = 0
            var sum = 0f
            var left = w
            var right = 0
            var top = h
            var bottom = 0
            fun visit(i: Int) {
                if (scores[i] >= .30f) {
                    sum += scores[i]
                    scores[i] = 0f
                    queue[tail++] = i
                }
            }
            visit(start)
            while (head < tail) {
                val i = queue[head++]
                val x = i % w
                val y = i / w
                left = min(left, x)
                right = max(right, x)
                top = min(top, y)
                bottom = max(bottom, y)
                if (x > 0) visit(i-1)
                if (x+1 < w) visit(i+1)
                if (y > 0) visit(i-w)
                if (y+1 < h) visit(i+w)
            }
            if (tail < 16 || sum / tail < .50f || bottom-top < 3 || right-left < 2) continue
            val pad = max(3, ((bottom-top) * .68).roundToInt())
            val box = Rect(max(0, left-pad)*image.width/w, max(0, top-pad)*image.height/h,
                min(w, right+pad+1)*image.width/w, min(h, bottom+pad+1)*image.height/h)
            if (box.width() >= 4 && box.height() >= 5) found.add(box)
            if (found.size >= 150) break
        }
        return found
    }

    private fun read(session: OrtSession, crop: Bitmap, boost: Boolean): String {
        val w = (48.0 * crop.width / crop.height).roundToInt().coerceIn(1, 1536)
        val scores = infer(session, crop, w, 48, max(320, w), boost)
        val size = symbols.size
        require(scores.size % size == 0)
        val text = StringBuilder()
        var prev = 0
        for (i in scores.indices step size) {
            var best = 0
            for (j in 1 until size) if (scores[i+j] > scores[i+best]) best = j
            if (best != 0 && best != prev) text.append(symbols[best])
            prev = best
        }
        return text.toString().trim(' ', '•', '.', '·')
    }

    fun scan(bytes: ByteArray): Map<String, Any> {
        val image = decode(bytes)
        try {
            val rects = boxes(image)
            val rows = model("latin").use { session ->
                rects.map { box ->
                    val crop = Bitmap.createBitmap(image, box.left, box.top, box.width(), box.height())
                    val texts = try {
                        val results = mutableListOf(read(session, crop, false), read(session, crop, true))
                        // Allow a separated quantity while stopping at an adjacent word.
                        val next = rects.filter {
                            it.left >= box.right && it.width() > it.height() * 1.5 &&
                                abs(it.centerY() - box.centerY()) < box.height() * .6
                        }.minOfOrNull { it.left } ?: image.width
                        val end = min(next, box.right + box.height())
                        if (box.width() > box.height() && end > box.right + 4) {
                            val wide = Bitmap.createBitmap(image, box.left, box.top, end - box.left, box.height())
                            results.add(read(session, wide, false))
                            if (wide !== image) wide.recycle()
                        }
                        results.distinct()
                    } finally {
                        if (crop !== image) crop.recycle()
                    }
                    mapOf("variants" to texts, "x" to box.left, "right" to box.right,
                        "y" to box.centerY(), "height" to box.height())
                }
            }
            return mapOf("rows" to rows, "words" to words)
        } finally {
            image.recycle()
        }
    }
}
