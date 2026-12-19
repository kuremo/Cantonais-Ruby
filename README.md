# 粵 CantonaisRuby

Application Android (et version web/PWA) qui affiche la **prononciation cantonaise au-dessus de chaque caractère chinois**, en rubis (comme des furigana), pour suivre des paroles en chantant et les coller dans Word.

- Romanisation **Yale à accents** par défaut (`làuh fēi`), bascule en un geste vers le **Jyutping chiffré** (`lau4 fei1`).
- Chinois traditionnel, simplifié et caractères propres au cantonais (咗、唔、嘅、哋…).
- **100 % hors ligne** : le dictionnaire est embarqué dans l'application.
- **Traduction française mot à mot** sous chaque ligne, avec **la même couleur pour le mot chinois et sa traduction**.
- **🔊 Écoute de la prononciation** en cantonais de Hong Kong (voix du téléphone), ligne par ligne ou caractère par caractère, vitesse réglable.
- Choix manuel de la lecture des caractères à plusieurs prononciations (touche le caractère souligné en pointillé).
- Réglages : taille du texte, taille des rubis, interligne, thème sombre, couleur par ton, mode chant plein écran.
- Exports : **Copier pour Word**, **.docx natif avec rubis Word**, HTML, PNG, partage direct vers Word/Drive/Gmail.
- Sans pub, sans compte, sans pistage.

## 📱 Installer sur Android

1. Sur le téléphone, ouvre la page **Releases → latest** du dépôt :
   `https://github.com/kuremo/Cantonais-Ruby/releases/tag/latest`
2. Touche **CantonaisRuby.apk** pour le télécharger.
3. Ouvre le fichier téléchargé. Si Android le demande, autorise « Installer des applis inconnues » pour ton navigateur, puis touche **Installer**.
4. Play Protect peut afficher un avertissement (appli hors Play Store) : « Plus de détails → Installer quand même ».

**Mises à jour** : l'application vérifie la release `latest` au démarrage (au plus toutes les 6 h, et via Réglages → « Vérifier les mises à jour »). Si une version plus récente existe, elle propose de télécharger le nouvel APK ; il suffit de l'ouvrir et de toucher « Mettre à jour ». Android exige toujours ce dernier appui : aucune appli hors Play Store ne peut se mettre à jour en silence. La vérification est le seul usage d'Internet ; l'annotation reste hors ligne.

Astuce : depuis n'importe quelle appli (navigateur, notes…), « Partager » un texte vers CantonaisRuby le colle directement dans la zone de saisie.

## 🔊 Voix cantonaise

La lecture utilise le moteur de synthèse vocale d'Android. Si l'appli signale qu'il manque la voix cantonaise : *Paramètres → Gestion générale (ou Système) → Synthèse vocale → Moteur Google → Installer les données vocales → Chinois (Hong Kong)*. Une fois la voix téléchargée, elle fonctionne hors ligne.

## 🇫🇷 Traduction

La traduction est **mot à mot** et hors ligne : chaque ligne est découpée en mots (plus long mot connu du dictionnaire) et chaque mot reçoit sa traduction la plus courante, dans la même couleur que le mot chinois. Ce n'est pas une traduction littéraire de la phrase : l'ordre des mots reste celui du chinois, et un mot à plusieurs sens peut recevoir le mauvais. Les mots grammaticaux cantonais (咗、嘅、啦、唔…) ont des gloses courtes faites main dans `web/src/fr-overrides.tsv`, facile à compléter.

## 📝 Word : ce qui marche et les limites connues

| Méthode | Résultat |
|---|---|
| **.docx** (bouton `.docx` ou `↗` pour l'envoyer à Word) | ✅ Recommandé. Vrais rubis Word (`<w:ruby>` / `<w:rt>`) : Word pour Windows/Mac, Word Android/iOS, Word en ligne, LibreOffice. Modifiables via *Accueil → Guide phonétique*. |
| **Copier pour Word** puis coller | ⚠️ Dépend de la version. Word pour Windows/Mac (2016, 2019, 2021, 365) convertit en général le HTML `<ruby>` en guide phonétique. Word Android/iOS et Google Docs ignorent souvent les rubis au collage : tu obtiens alors `月(yuht)光(gwōng)`. Dans ce cas, utilise le .docx. |
| **HTML** | Fichier ouvrable dans n'importe quel navigateur, et aussi dans Word (*Fichier → Ouvrir*). |
| **PNG** | Image haute définition (fond clair ou sombre selon le thème), idéale pour afficher pendant le chant. |

Autres limites : Google Docs ne gère pas les rubis Word (il les aplatit). La lecture d'un caractère polyphone est choisie selon le contexte de la ligne (précision ≈ 99 %), corrige-la à la main si besoin.

## 📚 Dictionnaire et licences

- Moteur et dictionnaire : [**to-jyutping**](https://github.com/CanCLID/to-jyutping) de CanCLID (粵語計算語言學基礎建設組), licence **BSD-2-Clause**. Ses données proviennent de [**Rime Cantonese**](https://github.com/rime/rime-cantonese) (licence **CC BY 4.0**) et sont segmentées en mots pour choisir la bonne lecture des polyphones.
- Traduction française : [**YFDICT**](https://cantonais.org) (dictionnaire cantonais-français de cantonais.org, basé sur CC-Canto de Pleco, **CC BY-SA 3.0**) et [**French CEDICT**](https://github.com/MityaPolianskii/french-cedict) (CFDICT de Chine Informations, CC BY-SA 3.0, et ajouts relus, CC BY-SA 4.0, dérivés de CC-CEDICT). Le fichier compact `web/src/fr-dict.tsv` est généré par `npm run dict` à partir de `web/data-src/` et reste sous **CC BY-SA 4.0**.
- Conversion Jyutping → Yale : code maison (`web/src/romanize.js`), selon le système Yale de Huang & Kok (1958) : ton 1 macron (ā), ton 2 aigu (á), ton 3 sans marque, tons 4/5/6 avec *h* (àh, áh, ah).
- Code de l'application : licence **MIT** (voir `LICENSE`).

## 🏗️ Structure

```
web/                      Interface (HTML/CSS/JS) — aussi utilisable seule en PWA
  src/annotate.js         Annotation (to-jyutping)
  src/romanize.js         Jyutping → Yale accentué
  src/exporters.js        HTML <ruby>, .docx (w:ruby), PNG (canvas), texte brut
  src/translate.js        Découpage en mots + traduction mot à mot
  src/fr-dict.tsv         Dictionnaire chinois → français compact (généré)
  src/zip.js              Petit écrivain ZIP pour le .docx
  src/platform.js         Pont Android / repli navigateur
  test/                   Tests (npm test)
android/                  Appli Android (WebView + pont Java : presse-papiers HTML, fichiers, mises à jour)
.github/workflows/release.yml   Compile l'APK et met à jour la release « latest » à chaque push sur main
```

## ⚙️ Commandes

### Initialiser le dépôt et pousser le code

Crée d'abord sur GitHub un dépôt **public** vide nommé `Cantonais-Ruby`, puis :

```bash
cd Cantonais-Ruby
git init -b main
git add .
git commit -m "CantonaisRuby : première version"
git remote add origin https://github.com/kuremo/Cantonais-Ruby.git
git push -u origin main
```

Le push déclenche le workflow **Build & Release APK** (onglet *Actions*). Après ~5 min, l'APK est sur `Releases → latest`.

### Vérifier le build

```bash
# Interface web : tests + build
cd web && npm ci && npm test && npm run build && cd ..

# APK (nécessite le SDK Android, ex. via Android Studio)
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk

# Suivre la CI depuis le terminal (GitHub CLI)
gh run list --workflow release.yml
gh run watch
gh release view latest
```

Essayer l'interface dans un navigateur : `cd web && npm run build && npx serve dist`.

### Version web (PWA, facultatif)

Dans *Settings → Pages*, choisis « GitHub Actions » comme source, puis dans *Settings → Secrets and variables → Actions → Variables*, crée `ENABLE_PAGES` = `true`. Au push suivant, l'appli est aussi publiée sur `https://kuremo.github.io/Cantonais-Ruby/` (installable depuis le navigateur, fonctionne hors ligne).

## 🔐 Signature de l'APK

Pour que les mises à jour s'installent par-dessus l'ancienne version, chaque APK doit être signé avec la **même clé**. Par défaut, la CI utilise la clé fournie dans `android/keystore/` (mot de passe `jyutpingruby`) : simple et stable, mais publique, donc n'importe qui pourrait signer un APK « compatible ». Ce n'est pas grave tant que tu installes uniquement depuis ta propre release.

Pour une clé privée, crée ces secrets dans *Settings → Secrets and variables → Actions* : `KEYSTORE_BASE64` (`base64 -w0 ma-cle.jks`), `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`. ⚠️ Changer de clé oblige à désinstaller une fois l'ancienne appli.
