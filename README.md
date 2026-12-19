# Factory Dashboard — Tableau de bord d'usine

Tableau de bord de production générique pour usine en **3 équipes** (A 06:00–14:00,
B 14:00–22:00, C 22:00–06:00), jour de production dès 06:00, lignes de production
dynamiques, interface **arabe / français / anglais**, temps réel sur tous les écrans.

## Fonctionnalités

- **Affichage global** : totaux de toutes les lignes, comparaison des équipes A/B/C
- **Affichage ligne** : production par heure vs objectif (8 h de l'équipe en cours)
- **Saisie ligne (Line Entry)** : chaque responsable saisit sa ligne, ligne et équipe
  imposées par le compte et par l'heure ; l'admin est aussi contrôleur
- **Admin** : gestionnaire des comptes (identifiant/mot de passe proposés par l'admin),
  lignes dynamiques, e-mails par équipe + SMTP, logo d'entreprise, plan d'action
- **Wallboard + Andon** : affichage atelier plein écran, rotation automatique,
  alerte rouge/orange quand une ligne décroche
- **Archive & rapports mensuels** : historique par période, export CSV/Excel
- **E-mails automatiques** : alerte objectif horaire manqué, rapport de fin de quart
  (3/jour), bilan du jour combiné à 06:00 — responsable production + e-mail de l'équipe
- **PWA** : ajout à l'écran d'accueil Android, plein écran
- Indicateurs : production, objectif, rebuts, arrêts et motifs, sécurité, qualité,
  absence, 5S, passation de quart

## Installation

### Windows (recommandé, PC serveur de l'usine)

1. Ouvrir le dossier `installer/`, double-cliquer **`INSTALLER.bat`**
   (Node.js est installé automatiquement via winget s'il est absent).
2. Lancer le raccourci **Factory Dashboard** créé sur le Bureau.
3. Ouvrir <http://localhost:4400> sur le PC serveur.
4. Depuis les autres postes et téléphones, même Wi-Fi : `http://IP-du-PC:4400`
   (fixer l'IP du PC serveur dans le routeur).

### Manuel (Node.js ≥ 22)

```bash
node server.js        # port 4400, variable PORT pour changer
```

Aucune dépendance npm : serveur Node pur, base SQLite locale dans `data/`
(créée au premier démarrage, sauvegarde quotidienne dans `data/backups/`).

## Première connexion

> ⚠️ **Compte par défaut : `admin` / `admin123` — changez le mot de passe
> immédiatement après la première connexion** (page Admin, gestion des comptes),
> puis créez un compte pour chaque responsable de ligne.

## Utilisation

- **Admin** : connexion séparée, crée les lignes et les comptes, renseigne les
  e-mails (responsable production + un par équipe) et le SMTP, importe le logo.
- **Responsable de ligne** : se connecte en Saisie ligne, voit uniquement sa ligne
  et l'équipe en cours, saisit chaque heure.
- **Écrans atelier** : Affichage global/ligne → plein écran, ou mode Wallboard + Andon.
- **Téléphone** : ouvrir l'adresse dans Chrome → « Ajouter à l'écran d'accueil ».

## Structure

```
index.html                  interface complète (ar/fr/en)
server.js                   serveur Node sans dépendances (auth, SSE, e-mails, rapports)
manifest.webmanifest, sw.js PWA
icons/                      icônes application
installer/                  installateur Windows autonome
docs/                       fiche responsable de ligne, guide d'installation, présentation
data/                       base SQLite locale (jamais versionnée, voir .gitignore)
```

## Sécurité

La base de données, les mots de passe SMTP et les secrets ne doivent jamais être
commités : ils sont exclus par `.gitignore`. Dépôt **privé** recommandé.
