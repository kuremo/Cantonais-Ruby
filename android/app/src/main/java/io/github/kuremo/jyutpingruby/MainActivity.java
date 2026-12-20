package io.github.kuremo.jyutpingruby;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.widget.FrameLayout;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Locale;

/**
 * CantonaisRuby : l'interface est une page web locale (assets/index.html),
 * servie hors ligne par WebViewAssetLoader. Ce pont Java fournit le
 * presse-papiers HTML (pour Word), l'enregistrement et le partage de fichiers.
 */
public class MainActivity extends Activity {
    private static final String START_URL = "https://appassets.androidplatform.net/assets/index.html";
    private static final int REQ_SAVE = 42;
    private static final int REQ_PICK = 43;
    private ValueCallback<Uri[]> fileCallback;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private FrameLayout root;
    private WebChromeClient chromeClient;

    private WebView webView;
    private byte[] pendingBytes;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private Locale ttsLocale = null;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                deliverSharedText(getIntent());
            }
        });
        chromeClient = new WebChromeClient() {
            // <input type="file"> : image de dossier, restauration d'une sauvegarde
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), REQ_PICK);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }

            // Plein écran de la vidéo YouTube
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) { callback.onCustomViewHidden(); return; }
                customView = view;
                customViewCallback = callback;
                root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                webView.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                if (customView == null) return;
                root.removeView(customView);
                customView = null;
                webView.setVisibility(View.VISIBLE);
                if (customViewCallback != null) customViewCallback.onCustomViewHidden();
            }
        };
        webView.setWebChromeClient(chromeClient);
        s.setMediaPlaybackRequiresUserGesture(true);
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        root = new FrameLayout(this);
        root.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
        checkForUpdate(false);
        initTts();
    }

    // ---- Synthèse vocale : cantonais de Hong Kong ------------------------------------
    private void initTts() {
        tts = new TextToSpeech(this, status -> {
            if (status != TextToSpeech.SUCCESS) return;
            ttsReady = true;
            Locale[] candidates = {
                    Locale.forLanguageTag("yue-HK"),
                    Locale.forLanguageTag("zh-HK"),
                    new Locale("yue", "HK"),
                    new Locale("zh", "HK"),
            };
            for (Locale l : candidates) {
                if (tts.isLanguageAvailable(l) >= TextToSpeech.LANG_COUNTRY_AVAILABLE) {
                    ttsLocale = l;
                    break;
                }
            }
            if (ttsLocale != null) tts.setLanguage(ttsLocale);
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { notifySpeakDone(); }
                @Override public void onError(String id) { notifySpeakDone(); }
            });
        });
    }

    private void notifySpeakDone() {
        runOnUiThread(() -> webView.evaluateJavascript("window.__speakDone && window.__speakDone()", null));
    }

    private void speakText(String text, float rate) {
        if (!ttsReady) { toast("Synthèse vocale en cours de démarrage…"); return; }
        if (ttsLocale == null) {
            runOnUiThread(() -> new AlertDialog.Builder(this)
                    .setTitle("Voix cantonaise manquante")
                    .setMessage("Installe la voix « Chinois (Hong Kong) / Cantonais » : Paramètres → Synthèse vocale → "
                            + "Moteur Google (Services vocaux Google) → Installer les données vocales.")
                    .setPositiveButton("Ouvrir les réglages", (d, w) -> {
                        try {
                            startActivity(new Intent("com.android.settings.TTS_SETTINGS"));
                        } catch (Exception e) {
                            startActivity(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA));
                        }
                    })
                    .setNegativeButton("Fermer", null)
                    .show());
            notifySpeakDone();
            return;
        }
        tts.setSpeechRate(rate);
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "cr-" + System.nanoTime());
    }

    @Override
    protected void onDestroy() {
        if (tts != null) tts.shutdown();
        super.onDestroy();
    }

    // ---- Mise à jour depuis la release GitHub « latest » -------------------------
    private static final String RELEASE_BASE = "https://github.com/" + BuildConfig.GITHUB_REPO + "/releases/download/latest/";

    private long installedVersionCode() {
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            return android.os.Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    /** Lit version.json sur la release latest ; propose le nouvel APK s'il est plus récent. */
    void checkForUpdate(boolean manual) {
        SharedPreferences prefs = getSharedPreferences("update", MODE_PRIVATE);
        long now = System.currentTimeMillis();
        if (!manual && now - prefs.getLong("lastCheck", 0) < 6L * 3600 * 1000) return;
        prefs.edit().putLong("lastCheck", now).apply();
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(RELEASE_BASE + "version.json").openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                c.setInstanceFollowRedirects(true);
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
                    String line;
                    while ((line = r.readLine()) != null) sb.append(line);
                }
                JSONObject j = new JSONObject(sb.toString());
                long remote = j.getLong("versionCode");
                String name = j.optString("versionName", String.valueOf(remote));
                String apk = j.optString("apk", "CantonaisRuby.apk");
                if (remote > installedVersionCode()) {
                    runOnUiThread(() -> new AlertDialog.Builder(this)
                            .setTitle("Mise à jour disponible")
                            .setMessage("La version " + name + " est disponible sur GitHub. Télécharger l'APK puis l'ouvrir pour l'installer ?")
                            .setPositiveButton("Télécharger", (d, w) -> startActivity(
                                    new Intent(Intent.ACTION_VIEW, Uri.parse(RELEASE_BASE + apk))))
                            .setNegativeButton("Plus tard", null)
                            .show());
                } else if (manual) {
                    toast("Tu as déjà la dernière version (" + BuildConfig.VERSION_NAME + ")");
                }
            } catch (Exception e) {
                if (manual) toast("Vérification impossible (connexion ?)");
            }
        }).start();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        deliverSharedText(intent);
    }

    /** Texte reçu via « Partager » depuis une autre app : on le place dans la zone de saisie. */
    private void deliverSharedText(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null) return;
        intent.setAction(Intent.ACTION_MAIN);
        String js = "(function(t){var i=document.getElementById('input');i.value=t;"
                + "i.dispatchEvent(new Event('input'));})(" + JSONObject.quote(text) + ")";
        webView.evaluateJavascript(js, null);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        if (customView != null) {
            chromeClient.onHideCustomView();
            return;
        }
        webView.evaluateJavascript(
                "(function(){return window.__onBack ? window.__onBack() : 0})()",
                value -> {
                    if (!"1".equals(value)) MainActivity.super.onBackPressed();
                });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK) {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                fileCallback = null;
            }
            return;
        }
        if (requestCode != REQ_SAVE) return;
        byte[] bytes = pendingBytes;
        pendingBytes = null;
        if (resultCode != RESULT_OK || data == null || data.getData() == null || bytes == null) return;
        try (OutputStream os = getContentResolver().openOutputStream(data.getData())) {
            os.write(bytes);
            toast("Fichier enregistré");
        } catch (Exception e) {
            toast("Échec de l'enregistrement : " + e.getMessage());
        }
    }

    private void toast(String msg) {
        runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_LONG).show());
    }

    private class Bridge {
        @JavascriptInterface
        public void copyHtml(String html, String text) {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newHtmlText("CantonaisRuby", text, html));
        }

        @JavascriptInterface
        public String getClipboardText() {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (!cm.hasPrimaryClip() || cm.getPrimaryClip().getItemCount() == 0) return "";
            CharSequence t = cm.getPrimaryClip().getItemAt(0).coerceToText(MainActivity.this);
            return t == null ? "" : t.toString();
        }

        @JavascriptInterface
        public void saveFile(String base64, String filename, String mime) {
            pendingBytes = Base64.decode(base64, Base64.DEFAULT);
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(mime);
                i.putExtra(Intent.EXTRA_TITLE, filename);
                startActivityForResult(i, REQ_SAVE);
            });
        }

        @JavascriptInterface
        public void shareFile(String base64, String filename, String mime) {
            try {
                File dir = new File(getCacheDir(), "exports");
                dir.mkdirs();
                File f = new File(dir, filename);
                try (FileOutputStream fos = new FileOutputStream(f)) {
                    fos.write(Base64.decode(base64, Base64.DEFAULT));
                }
                Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType(mime);
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(send, "Ouvrir / partager avec…")));
            } catch (Exception e) {
                toast("Partage impossible : " + e.getMessage());
            }
        }

        @JavascriptInterface
        public void speak(String text, float rate) {
            speakText(text, rate);
        }

        @JavascriptInterface
        public void stopSpeaking() {
            if (tts != null) tts.stop();
        }

        @JavascriptInterface
        public void checkUpdate() {
            checkForUpdate(true);
        }

        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public void toast(String msg) {
            MainActivity.this.toast(msg);
        }
    }
}
