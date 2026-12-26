# Factory Dashboard — Guide d'utilisation

Suivi de production en temps réel, 3 équipes **A / B / C** (06:00 / 14:00 / 22:00, journée de production dès 06:00), lignes dynamiques, interface **arabe / français / anglais**, plein écran.

## Rôles
- **Admin** : tout, y compris configuration, lignes, comptes, rapports. L'admin est aussi contrôleur et peut choisir n'importe quelle ligne.
- **Responsable de ligne** : saisit uniquement sa ligne (ligne imposée par le compte, équipe imposée par l'heure).

## Pages
- **Global Display** : vue d'ensemble de toutes les lignes, KPI du moment, alertes.
- **Line Display** : détail d'une ligne, courbe des 8 heures de l'équipe en cours.
- **Line Entry** : saisie horaire par le responsable de ligne (production, rebuts en indicateur, arrêts, commentaires).
- **Wallboard + Andon** : affichage atelier grand écran, alertes Andon visibles de loin.
- **Archive / Rapports mensuels** : historique par mois et période, filtres ligne/équipe, totaux, graphiques jour/semaine/mois, comparaisons, export CSV pour Excel.
- **Admin** : lignes, comptes, objectifs, logo, configuration des rapports par e-mail par équipe.

> Version du pack : **sans onglet Scrap** (retiré à la demande de Kamel le 26/12/2026, comme dans l'aperçu). Le rebut reste un indicateur de saisie/KPI/rapports, pas une page dédiée.

## Usage quotidien
1. Début d'équipe : chaque responsable ouvre Line Entry avec son compte, sa ligne est imposée, l'équipe suit l'heure.
2. Chaque heure : saisir production et indicateurs de l'heure écoulée.
3. En continu : Global Display / Wallboard affichés en atelier ; traiter les alertes Andon.
4. Fin d'équipe / de journée : vérifier les rapports e-mail par équipe si SMTP configuré.
5. Fin de mois : Archive / Rapports mensuels, export CSV si analyse Excel.

## Rapports e-mail
Configurés dans Admin (SMTP). Pour Gmail : activer la validation en 2 étapes, créer un **mot de passe d'application**, hôte `smtp.gmail.com`, port 587. Ne partagez jamais ce mot de passe. Sans SMTP, les rapports sont journalisés et visibles dans Admin.

## Sauvegarde
- Base locale SQLite dans le dossier `data\` de l'installation, avec sauvegardes.
- Copiez régulièrement le dossier `data\` sur un support externe, serveur arrêté de préférence.
- Avant toute mise à jour : sauvegarde de `data\`.

## Dépannage
- **Page inaccessible** : serveur lancé sur le PC hôte ? Essayez http://localhost:4400/ sur le PC hôte.
- **Autre poste bloqué** : même réseau ? Pare-feu : autoriser le port 4400 en réseau privé. Vérifiez l'IP avec `ipconfig`.
- **Node.js introuvable** : installez Node.js LTS depuis https://nodejs.org, puis relancez le raccourci.
- **E-mail refusé (535)** : mot de passe d'application Gmail requis, pas le mot de passe du compte.
- **Mauvaise ligne/équipe** : la ligne vient du compte, l'équipe de l'heure du PC — vérifiez l'horloge du PC hôte (Africa/Tunis).

## Limites
- Le PC hôte doit rester allumé pour l'accès réseau.
- Mode téléphone par « Ajouter à l'écran d'accueil » sur le réseau local (HTTP), pas d'APK.
- Changez le mot de passe admin par défaut dès la première connexion.


## Navigation (v2.2)
La navigation est une **barre latérale** (sidebar Astryx atelier), comme l'aperçu : logo, titre et badge **v2.2**, puis les pages Affichage global, Affichage ligne, Saisie ligne, Archives et rapports, Admin, et le choix de langue en bas. En arabe (RTL) la barre est à droite ; en français/anglais à gauche. Sur téléphone, le bouton **☰** ouvre la barre en tiroir. Aucun onglet Scrap.
