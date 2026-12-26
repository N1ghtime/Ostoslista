package fi.ostoslista.ostoslista

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    private var scanning = false
    private var catalogue = false
    private var pending: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "ostoslista/recognition")
            .setMethodCallHandler { call, result ->
                val bytes = call.arguments as? ByteArray
                if (call.method != "scan" || bytes == null || scanning) {
                    result.error("scan", "Invalid request or already scanning", null)
                } else {
                    scanning = true
                    Thread {
                        val outcome = runCatching { Handwriting(assets).scan(bytes) }
                        runOnUiThread {
                            scanning = false
                            outcome.fold({ result.success(it) }, {
                                android.util.Log.e("OstoslistaOCR", "Offline inference failed", it)
                                result.error("scan", it.javaClass.simpleName, null)
                            })
                        }
                    }.start()
                }
            }
        val folder = File(cacheDir, "shared-backups").apply { mkdirs() }
        folder.listFiles()?.filter { it.isFile && it.lastModified() < System.currentTimeMillis() - 86400000L }
            ?.forEach { it.delete() }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "ostoslista/backups")
            .setMethodCallHandler { call, result ->
                try {
                    when (call.method) {
                        "directory" -> result.success(folder.absolutePath)
                        "share" -> {
                            val file = File(call.arguments as String).canonicalFile
                            require(file.parentFile == folder.canonicalFile && file.extension in setOf("ostoslista", "json"))
                            val uri = FileProvider.getUriForFile(this, "$packageName.backups", file)
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = if (file.extension == "json") "application/json" else "application/octet-stream"
                                putExtra(Intent.EXTRA_STREAM, uri)
                                clipData = ClipData.newRawUri("Ostoslista", uri)
                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            }
                            startActivity(Intent.createChooser(send, "Jaa tiedosto"))
                            result.success(null)
                        }
                        "pick", "pickCatalogue" -> {
                            check(pending == null)
                            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "*/*"
                            }, 6012)
                            catalogue = call.method == "pickCatalogue"
                            pending = result
                        }
                        else -> result.notImplemented()
                    }
                } catch (e: Exception) {
                    result.error("backup", "File operation failed", null)
                }
            }
    }

    @Deprecated("Flutter activity result bridge")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != 6012) {
            super.onActivityResult(requestCode, resultCode, data)
            return
        }
        val result = pending ?: return
        pending = null
        val uri = data?.data
        if (resultCode != Activity.RESULT_OK || uri == null) {
            result.success(null)
            return
        }
        val maxMiB = if (catalogue) 2048L else 512L
        Thread {
            var temp: File? = null
            try {
                require(uri.scheme == "content")
                val file = File.createTempFile("import-", ".ostoslista", cacheDir)
                temp = file
                requireNotNull(contentResolver.openInputStream(uri)).use { input ->
                    file.outputStream().use { output ->
                        val buffer = ByteArray(65536)
                        var total = 0L
                        while (true) {
                            val n = input.read(buffer)
                            if (n < 0) break
                            total += n
                            require(total <= maxMiB * 1024 * 1024)
                            output.write(buffer, 0, n)
                        }
                    }
                }
                runOnUiThread { result.success(file.absolutePath) }
            } catch (e: Exception) {
                temp?.delete()
                runOnUiThread { result.error("backup", "Cannot read file", null) }
            }
        }.start()
    }
}
