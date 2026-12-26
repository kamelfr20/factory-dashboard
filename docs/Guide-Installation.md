# Factory Dashboard — Guide d'installation

Application locale de suivi de production : elle tourne sur un PC Windows de l'usine et s'utilise depuis le navigateur, sur le réseau local. Aucun abonnement, données dans l'usine.

## Prérequis
- Windows 10/11
- Node.js LTS depuis https://nodejs.org (installer une seule fois si absent)

## Installation pas à pas
1. Décompressez le zip Factory Dashboard du pack.
2. Ouvrez le dossier de l'installateur et double-cliquez **`INSTALLER.bat`**. Si Windows demande une autorisation, acceptez.
3. L'application s'installe localement avec un raccourci sur le Bureau. Une règle pare-feu port **4400** (réseau privé) est ajoutée si vos droits le permettent.
4. Lancez le raccourci : le serveur démarre **en arrière-plan, sans fenêtre Node dans la barre des tâches**, et le navigateur s'ouvre sur **http://localhost:4400/**. Raccourci **« Factory Dashboard - Arreter »** sur le Bureau pour arrêter le serveur proprement.
5. Première connexion : utilisateur **`admin`**, mot de passe **`admin123`**.
6. **Changez immédiatement ce mot de passe** dans la page Admin, puis créez les comptes des lignes.

## Accès depuis un autre poste / téléphone
Le PC hôte doit rester allumé et le serveur lancé. Depuis le réseau local : `http://ADRESSE-IP-DU-PC:4400/` (exemple : `http://192.168.1.50:4400/`). Sur téléphone, ouvrez cette adresse puis « Ajouter à l'écran d'accueil » pour le mode application plein écran. Fixez si possible l'IP du PC hôte (réservation DHCP sur le routeur) pour que l'adresse ne change pas.

## Mise à jour
Relancez l'installateur du nouveau pack (il arrête tout seul l'ancienne instance, fenêtre Node minimisée comprise), ou remplacez uniquement les fichiers applicatifs indiqués dans le pack. **Ne touchez jamais au dossier `data\`** : il contient la base de production.

## Démarrage automatique avec Windows (optionnel)
L'installateur pose la question pendant l'installation. Répondez **O** pour que le serveur démarre tout seul à l'ouverture de session, en arrière-plan et sans ouvrir le navigateur ; **N** pour retirer ce démarrage automatique. Vérification : **Win+R**, tapez `shell:startup`.

## Désinstallation
Supprimez les raccourcis et le dossier d'installation (après sauvegarde de `data\` si besoin).

## Mise à jour et « l'ancienne version reste » (v2.2)
Cause corrigée : un ancien serveur lancé depuis un autre dossier gardait le port **4400** ; le raccourci voyait le port occupé et ouvrait donc l'ancienne version. L'installateur arrête **toute** ancienne instance (fichier PID, ligne de commande, et tout Node écoutant sur 4400 quel que soit son dossier), vérifie que le port est libéré, remplace les fichiers avec **vérification d'empreinte SHA256**, redémarre le serveur et **vérifie la version réellement servie** (`/api/health`). Le navigateur s'ouvre sur `http://localhost:4400/?v=2.2` et le badge **v2.2** est visible dans la barre latérale, sous le titre. Si le badge n'affiche pas v2.2, relancez l'installateur du nouveau zip ; vos données (`data\`) ne sont jamais écrasées.
