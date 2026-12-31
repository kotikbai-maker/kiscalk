package com.kismur4ik.kiscalc;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import androidx.activity.EdgeToEdge;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private static final long MAX_APK_BYTES = 150L * 1024 * 1024;
    private static final long MIN_APK_BYTES = 1024L * 1024;
    private static final String APK_MIME = "application/vnd.android.package-archive";

    private final Object lock = new Object();
    private volatile String dlState = "idle"; // idle | downloading | ready | error
    private volatile String dlVersion = "";
    private volatile String dlError = "";
    private volatile long dlReceived = 0;
    private volatile long dlTotal = 0;
    private volatile int dlPercent = 0;
    private volatile File dlFile = null;
    private volatile boolean pendingInstall = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new ApkUpdaterBridge(), "KisAndroidUpdater");
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingInstall && "ready".equals(dlState) && canInstallPackages()) {
            pendingInstall = false;
            installOnUiThread();
        }
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private static boolean isTrustedApkUrl(String raw) {
        try {
            Uri uri = Uri.parse(raw);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            String path = uri.getPath();
            if (scheme == null || host == null || path == null) return false;
            if (!"https".equalsIgnoreCase(scheme)) return false;
            String h = host.toLowerCase(Locale.US);
            boolean hostOk = h.equals("github.com") || h.endsWith(".github.com")
                    || h.equals("githubusercontent.com") || h.endsWith(".githubusercontent.com");
            return hostOk && path.toLowerCase(Locale.US).endsWith(".apk");
        } catch (Exception e) {
            return false;
        }
    }

    private static String safeVersion(String raw) {
        if (raw == null) return "";
        String v = raw.replaceAll("[^0-9.]", "");
        return v.length() > 20 ? v.substring(0, 20) : v;
    }

    private void startDownload(String rawUrl, String rawVersion) {
        if (!isTrustedApkUrl(rawUrl)) {
            synchronized (lock) {
                dlState = "error";
                dlError = "bad-url";
            }
            return;
        }
        final String version = safeVersion(rawVersion);
        if (version.isEmpty()) {
            synchronized (lock) {
                dlState = "error";
                dlError = "bad-version";
            }
            return;
        }

        final File dir = new File(getFilesDir(), "updates");
        if (!dir.exists() && !dir.mkdirs()) {
            synchronized (lock) {
                dlState = "error";
                dlError = "no-storage";
            }
            return;
        }
        final File target = new File(dir, "kis-apk-" + version + ".apk");

        synchronized (lock) {
            if ("downloading".equals(dlState) && version.equals(dlVersion)) return;
            if (target.isFile() && target.length() >= MIN_APK_BYTES) {
                dlState = "ready";
                dlVersion = version;
                dlFile = target;
                dlReceived = target.length();
                dlTotal = target.length();
                dlPercent = 100;
                dlError = "";
                return;
            }
            dlState = "downloading";
            dlVersion = version;
            dlError = "";
            dlReceived = 0;
            dlTotal = 0;
            dlPercent = 0;
            dlFile = null;
        }

        Thread thread = new Thread(() -> downloadTo(rawUrl, version, dir, target), "kis-apk-download");
        thread.setDaemon(true);
        thread.start();
    }

    private void downloadTo(String rawUrl, String version, File dir, File target) {
        File part = new File(dir, target.getName() + ".part");
        HttpURLConnection conn = null;
        try {
            URL url = new URL(rawUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "KisCalc-Updater");
            conn.setRequestProperty("Accept", "application/octet-stream");

            int code = conn.getResponseCode();
            if (code != HttpURLConnection.HTTP_OK) throw new IllegalStateException("http-" + code);

            long total = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                    ? conn.getContentLengthLong()
                    : conn.getContentLength();
            long received = 0;

            try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) > 0) {
                    received += read;
                    if (received > MAX_APK_BYTES) throw new IllegalStateException("too-large");
                    out.write(buffer, 0, read);
                    if (version.equals(dlVersion)) {
                        dlReceived = received;
                        dlTotal = total;
                        if (total > 0) dlPercent = (int) Math.min(99, (received * 100) / total);
                    }
                }
            }

            if (received < MIN_APK_BYTES) throw new IllegalStateException("too-small");
            if (target.exists() && !target.delete()) throw new IllegalStateException("replace");
            if (!part.renameTo(target)) throw new IllegalStateException("rename");

            synchronized (lock) {
                if (!version.equals(dlVersion)) return;
                dlFile = target;
                dlReceived = received;
                dlTotal = total > 0 ? total : received;
                dlPercent = 100;
                dlState = "ready";
                dlError = "";
            }
        } catch (Exception e) {
            try {
                if (part.exists()) part.delete();
            } catch (Exception ignored) {
                // best-effort cleanup of the partial download
            }
            synchronized (lock) {
                if (!version.equals(dlVersion)) return;
                dlState = "error";
                dlError = e.getMessage() == null ? "download" : e.getMessage();
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String stateJson() {
        try {
            JSONObject json = new JSONObject();
            json.put("state", dlState);
            json.put("version", dlVersion);
            json.put("error", dlError);
            json.put("received", dlReceived);
            json.put("total", dlTotal);
            json.put("percent", dlPercent);
            File file = dlFile;
            json.put("installable", file != null && file.isFile());
            return json.toString();
        } catch (Exception e) {
            return "{\"state\":\"error\",\"error\":\"state\"}";
        }
    }

    private void requestInstall() {
        synchronized (lock) {
            if (!"ready".equals(dlState) || dlFile == null || !dlFile.isFile()) return;
        }
        runOnUiThread(() -> {
            if (!canInstallPackages()) {
                pendingInstall = true;
                try {
                    Intent intent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName()));
                    startActivity(intent);
                } catch (Exception e) {
                    pendingInstall = false;
                    synchronized (lock) {
                        dlState = "error";
                        dlError = "install-permission";
                    }
                }
                return;
            }
            launchInstaller();
        });
    }

    private void installOnUiThread() {
        runOnUiThread(() -> {
            if (canInstallPackages()) launchInstaller();
        });
    }

    private void launchInstaller() {
        File file = dlFile;
        if (file == null || !file.isFile()) return;
        try {
            Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, APK_MIME);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            intent.setClipData(ClipData.newRawUri("apk", uri));
            startActivity(intent);
        } catch (Exception e) {
            synchronized (lock) {
                dlState = "error";
                dlError = "install";
            }
        }
    }

    public class ApkUpdaterBridge {
        @JavascriptInterface
        public void downloadApk(String url, String version) {
            startDownload(url, version);
        }

        @JavascriptInterface
        public String getState() {
            return stateJson();
        }

        @JavascriptInterface
        public void installApk() {
            requestInstall();
        }
    }
}
