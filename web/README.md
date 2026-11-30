# JWasm dans le navigateur

L’éditeur MASM utilise Monaco, le composant d’édition de VS Code. Il propose
une minicarte, la recherche et le remplacement, ainsi qu’une palette
de commandes accessible avec `F1` dans l’éditeur ou sous **View → Command Palette**.

JWasm est compilé en WebAssembly et génère des fichiers objet x86 ou x86-64
selon le format sélectionné. Chaque assemblage s’exécute dans un Web Worker
avec son système de fichiers virtuel en mémoire.

## Construire et prévisualiser

Prérequis : Node.js 22+ et le SDK Emscripten activé dans le terminal
(`emcc --version`). Le projet a été préparé pour Emscripten 4.0.10.

Depuis la racine du dépôt :

```sh
cd web
npm ci
npm run build
npm test
npm run preview
```

`npm run build:wasm` compile uniquement JWasm et génère le module et son chargeur
dans `public/wasm/`. `npm run dev` lance le serveur de développement après cette
compilation. Sur PowerShell, utilisez `npm.cmd` si la politique d’exécution
bloque `npm.ps1`.

## Hébergement et usage

Servez le contenu de `dist/` par HTTP(S), y compris sous un sous-répertoire.
Le serveur statique doit servir `.wasm` avec le type `application/wasm`.

Créez des fichiers `.asm` ou `.inc` via **File → New file** ou le bouton **+**.
Chaque onglet conserve son texte et son historique d’édition pendant la
session. **File → Download source** télécharge le code de l’onglet actif.
L’explorateur à gauche permet de créer, renommer et supprimer des fichiers
et dossiers locaux. Sélectionnez un dossier pour y créer un fichier ou un
sous-dossier. Les directives `INCLUDE` peuvent utiliser des chemins relatifs.

Dans **Templates**, choisissez un exemple intégré ou ouvrez **Load from URL**
pour ajouter un fichier à partir de son URL brute. Le serveur distant doit
permettre l’accès CORS. La coloration MASM s’appuie sur les tables
d’instructions, de registres et de directives de JWasm.

Sélectionnez un onglet `.asm`, choisissez les formats dans **Build** et lancez
**Assemble** (`Ctrl`/`⌘` + `Entrée`). Les autres fichiers ouverts sont disponibles
dans le système de fichiers virtuel pour les directives `INCLUDE` par nom de
fichier, avec la même casse. **Build Output** affiche les diagnostics et
**Downloads** contient les objets du dernier assemblage.

Le code source de JWasm est disponible à la racine de ce dépôt selon les
conditions de [sa licence](../License.txt).

## Disquette et PC virtuel

Le menu **Virtual PC** ouvre l’explorateur FAT12, démarre v86 ou télécharge
`GASPARDOSDISK.img`. Chaque chargement de la page récupère l’image d’origine
`GASPARDOSDISK` du dépôt. Dans l’explorateur, ouvrez un dossier par son nom
et téléchargez un fichier par son nom. **Add .COM** ajoute un programme DOS
à la racine. Utilisez un nom DOS 8.3, par exemple `HELLO.COM`.

Au démarrage, le dernier programme compilé au format **DOS COM** est copié
à la racine de la disquette de session. Son nom est tronqué à huit caractères
avant l’extension `.COM` et affiché dans la fenêtre du PC virtuel. Une nouvelle
compilation remplace le fichier du même nom au prochain démarrage.

Le PC démarre sur une copie de la disquette modifiée dans l’explorateur.
Les écritures de DOS restent dans cette copie jusqu’à l’arrêt du PC.
Téléchargez la disquette depuis le menu pour conserver les ajouts faits
dans l’explorateur. Les réglages exposent la RAM, la mémoire VGA, le niveau
CPUID, le JIT, le clavier, la souris PS/2, le haut-parleur et le second port série.

Les fichiers de firmware proviennent du dépôt
[copy/v86, révision 3d290f2](https://github.com/copy/v86/tree/3d290f2/bios).

## Dépôts GitHub

**GitHub → Open GaspardPOP** ouvre le dépôt fourni. L’entrée **Open repository
URL** accepte l’URL principale d’un autre dépôt GitHub public. La liste permet
de filtrer et d’ouvrir les fichiers ASM et INC de la branche par défaut.
L’arborescence du dépôt apparaît automatiquement dans l’explorateur.
Les fichiers texte pris en charge s’ouvrent dans l’éditeur et les autres
fichiers s’ouvrent sur GitHub.
Les modifications restent dans les onglets de la session et se téléchargent
avec **File → Download source**.

Sélectionnez un fichier ASM puis lancez **Assemble**. JWasm charge les
fichiers du dépôt référencés par les directives `INCLUDE` à chemin littéral
et utilise le contenu modifié des onglets ouverts. Pour `PMTERM.ASM` et
`PWTERM64.ASM`, le format **DOS COM** est présélectionné.
