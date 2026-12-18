package app.d4c;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Toast;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;

/**
 * D4C as an Android app: one full-screen WebView that runs the editor from the
 * files bundled inside the APK. Nothing is uploaded and nothing is kept between
 * launches; exported videos go to Movies/D4C on the phone.
 */
public class MainActivity extends Activity {
    // The editor is served from this made-up https address so ES modules work.
    // Requests to it never leave the phone: they are answered from the APK's assets.
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int PICK_FILES = 1;
    private static final int SAVE_AS = 2;

    private WebView web;
    private ValueCallback<Uri[]> pickCallback;
    private final Handler main = new Handler(Looper.getMainLooper());

    // export being saved
    private File saveTemp;
    private OutputStream saveOut;
    private String saveName;
    private String saveMime;

    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html");
        TYPES.put("js", "text/javascript");
        TYPES.put("css", "text/css");
        TYPES.put("woff2", "font/woff2");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("png", "image/png");
        TYPES.put("json", "application/json");
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#020604"));
        w.setNavigationBarColor(Color.parseColor("#020604"));

        cleanOldExports();
        createWebView();
    }

    /** Leftover export files from a session that was killed before it finished. */
    private void cleanOldExports() {
        File[] old = getCacheDir().listFiles();
        if (old == null) return;
        for (File f : old) if (f.getName().startsWith("export")) f.delete();
    }

    private void createWebView() {
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#020604"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(false); // the editor keeps nothing between launches
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);

        web.addJavascriptInterface(new Bridge(), "D4CAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return serve(req.getUrl(), req.getMethod());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u = Uri.parse(url);
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) return false;
                // web links open in the phone's browser; anything else (intent:, file:, ...) is ignored
                if ("https".equals(u.getScheme()) || "http".equals(u.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                }
                return true;
            }

            /** Android 8+: the page ran out of memory (e.g. a huge video). Start a fresh editor instead of crashing.
             *  (No @Override: the old platform jar this is built with doesn't know the method.) */
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view != web) return true;
                ViewGroup parent = (ViewGroup) web.getParent();
                if (parent != null) parent.removeView(web);
                web.destroy();
                web = null;
                if (pickCallback != null) { pickCallback.onReceiveValue(null); pickCallback = null; }
                Toast.makeText(MainActivity.this, "D4C ran out of memory and had to restart. Try smaller or fewer files.", Toast.LENGTH_LONG).show();
                createWebView();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (pickCallback != null) pickCallback.onReceiveValue(null);
                pickCallback = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                ArrayList<String> mimes = new ArrayList<>();
                boolean anyFile = false;
                for (String a : params.getAcceptTypes()) {
                    for (String part : a.split(",")) {
                        String t = part.trim();
                        if (t.isEmpty()) continue;
                        if (t.contains("/")) mimes.add(t); else anyFile = true; // .ttf etc: allow all
                    }
                }
                if (!anyFile && !mimes.isEmpty()) i.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0]));
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(Intent.createChooser(i, "Add to D4C"), PICK_FILES);
                } catch (Exception e) {
                    pickCallback = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                request.deny(); // the editor never needs the camera or microphone
            }
        });

        web.loadUrl(START);
    }

    /** Answers requests for the app's own address from the bundled files. */
    private WebResourceResponse serve(Uri u, String method) {
        if (!HOST.equals(u.getHost())) return null;
        String path = u.getPath();
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        if (path.contains("..") || !"GET".equals(method)) return notFound();
        String ext = MimeTypeMap.getFileExtensionFromUrl(path);
        String type = TYPES.get(ext);
        if (type == null) type = "application/octet-stream";
        try {
            InputStream in = getAssets().open("www" + path, AssetManager.ACCESS_STREAMING);
            WebResourceResponse r = new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, in);
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-store");
            h.put("X-Content-Type-Options", "nosniff");
            r.setResponseHeaders(h);
            return r;
        } catch (IOException e) {
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", null);
        r.setStatusCodeAndReasonPhrase(404, "Not found");
        return r;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == PICK_FILES) {
            Uri[] picked = null;
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    picked = new Uri[n];
                    for (int k = 0; k < n; k++) picked[k] = data.getClipData().getItemAt(k).getUri();
                } else if (data.getData() != null) {
                    picked = new Uri[] { data.getData() };
                }
            }
            if (pickCallback != null) pickCallback.onReceiveValue(picked);
            pickCallback = null;
        } else if (code == SAVE_AS) {
            if (result == RESULT_OK && data != null && data.getData() != null) {
                final Uri dest = data.getData();
                final File src = takeTemp();
                new Thread(new Runnable() {
                    public void run() {
                        boolean ok = copyFile(src, dest);
                        done(ok ? "your chosen folder" : null);
                    }
                }).start();
            } else {
                deleteTemp();
                done(null);
            }
        }
        super.onActivityResult(code, result, data);
    }

    @Override
    public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("window.D4CBack ? D4CBack() : false", new ValueCallback<String>() {
            public void onReceiveValue(String handled) {
                if ("true".equals(handled)) return;
                web.evaluateJavascript("window.D4CHasWork ? D4CHasWork() : false", new ValueCallback<String>() {
                    public void onReceiveValue(String work) {
                        if (!"true".equals(work)) { finish(); return; }
                        new AlertDialog.Builder(MainActivity.this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                                .setTitle("Leave D4C?")
                                .setMessage("Your edit is not saved anywhere. Export it first if you want to keep it.")
                                .setPositiveButton("Leave", new DialogInterface.OnClickListener() {
                                    public void onClick(DialogInterface d, int x) { finish(); }
                                })
                                .setNegativeButton("Stay", null)
                                .show();
                    }
                });
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        // stop playback when the app goes to the background (an export keeps going)
        if (web != null) web.evaluateJavascript("window.D4CPause && D4CPause()", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.D4CResume && D4CResume()", null);
    }

    @Override
    protected void onDestroy() {
        deleteTemp();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // ---------- saving an export ----------

    private void done(final String where) {
        final String js = "window.D4CSaved && D4CSaved(" + (where == null ? "null" : "'" + where.replace("'", "") + "'") + ")";
        main.post(new Runnable() {
            public void run() { if (web != null) web.evaluateJavascript(js, null); }
        });
    }

    /** Hands over the finished export file, so a new export can't delete it mid-copy. */
    private synchronized File takeTemp() {
        File f = saveTemp;
        saveTemp = null;
        return f;
    }

    private boolean copyFile(File src, Uri dest) {
        if (src == null) return false;
        try (InputStream in = new FileInputStream(src);
             OutputStream out = getContentResolver().openOutputStream(dest)) {
            if (out == null) return false;
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            src.delete();
        }
    }

    private synchronized void deleteTemp() {
        if (saveTemp != null) { saveTemp.delete(); saveTemp = null; }
    }

    /** Android 10 and newer: straight into Movies/D4C, where the gallery sees it. No permission needed. */
    private String saveToMovies(File src) {
        ContentResolver cr = getContentResolver();
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, saveName);
        v.put(MediaStore.MediaColumns.MIME_TYPE, saveMime);
        v.put("relative_path", Environment.DIRECTORY_MOVIES + "/D4C");
        v.put("is_pending", 1);
        Uri item = cr.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
        if (item == null) { src.delete(); return null; }
        if (!copyFile(src, item)) {
            cr.delete(item, null, null);
            return null;
        }
        ContentValues fin = new ContentValues();
        fin.put("is_pending", 0);
        cr.update(item, fin, null, null);
        return "Movies/D4C";
    }

    private class Bridge {
        @JavascriptInterface
        public void beginSave(String name, String mime) {
            synchronized (MainActivity.this) { beginSaveLocked(name, mime); }
        }

        private void beginSaveLocked(String name, String mime) {
            try {
                if (saveOut != null) saveOut.close();
                deleteTemp();
                saveName = name.replaceAll("[^A-Za-z0-9._-]", "_");
                if (saveName.isEmpty() || saveName.startsWith(".")) saveName = "d4c-video" + saveName;
                saveMime = mime.split(";")[0].trim();
                if (!saveMime.matches("video/[a-z0-9.+-]+")) saveMime = "video/mp4";
                saveTemp = File.createTempFile("export", null, getCacheDir());
                saveOut = new FileOutputStream(saveTemp);
            } catch (IOException e) {
                saveOut = null;
            }
        }

        @JavascriptInterface
        public void appendChunk(String b64) {
            synchronized (MainActivity.this) { appendChunkLocked(b64); }
        }

        private void appendChunkLocked(String b64) {
            if (saveOut == null) return;
            try {
                saveOut.write(Base64.decode(b64, Base64.DEFAULT));
            } catch (IOException | IllegalArgumentException e) {
                try { saveOut.close(); } catch (IOException ignored) { }
                saveOut = null;
                deleteTemp();
            }
        }

        @JavascriptInterface
        public void finishSave() {
            synchronized (MainActivity.this) { finishSaveLocked(); }
        }

        private void finishSaveLocked() {
            if (saveOut == null) { done(null); return; }
            try { saveOut.close(); } catch (IOException ignored) { }
            saveOut = null;
            if (Build.VERSION.SDK_INT >= 29) {
                final File src = takeTemp();
                new Thread(new Runnable() {
                    public void run() {
                        String where;
                        try { where = saveToMovies(src); } catch (Exception e) { where = null; if (src != null) src.delete(); }
                        done(where);
                    }
                }).start();
            } else {
                // Older phones: let the person pick where it goes.
                main.post(new Runnable() { public void run() {
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(saveMime);
                    i.putExtra(Intent.EXTRA_TITLE, saveName);
                    try {
                        startActivityForResult(i, SAVE_AS);
                    } catch (Exception e) {
                        deleteTemp();
                        done(null);
                    }
                } });
            }
        }

        @JavascriptInterface
        public void keepAwake(final boolean on) {
            main.post(new Runnable() {
                public void run() {
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
    }
}
