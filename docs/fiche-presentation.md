# Factory Dashboard — Fiche de présentation
*Version du 19 décembre 2026 — tableau de bord de production générique, usine en 3 équipes*

## Principe
Chaque responsable de ligne se connecte avec son compte, saisit les données de sa ligne heure par heure, et l'affichage se met à jour instantanément sur tous les écrans (Global, Ligne, Wallboard atelier).

## Équipes et journée de production
- Équipe A : 06:00–14:00 · Équipe B : 14:00–22:00 · Équipe C : 22:00–06:00
- La journée de production commence à 06:00 : l'équipe de nuit C est rattachée au jour commencé la veille au matin, jamais coupée en deux dates.
- L'équipe en cours est présélectionnée automatiquement selon l'heure.

## Pages
1. **Global Display** — résultats de toutes les lignes, comparaison des équipes A/B/C, plein écran.
2. **Line Display** — une ligne en détail, production par heure vs objectif sur les 8 h de l'équipe en cours, plein écran.
3. **Line Entry** — saisie par le responsable de ligne : il ne voit que sa ligne (production, objectif, rebut, arrêts et causes, sécurité, qualité, absences, 5S, note de passation de quart).
4. **Admin** — accès séparé, l'admin est le gestionnaire des comptes : lignes dynamiques (ajout/retrait selon le besoin), comptes utilisateurs (identifiant et mot de passe proposés par l'admin), logo de l'entreprise, e-mails, plan d'action.
5. **Wallboard + Andon (atelier)** — grands chiffres lisibles de loin, rotation automatique entre vue globale et chaque ligne, alerte couleur : vert dans l'objectif, orange en retard, rouge loin sous l'objectif ou ligne arrêtée.
6. **Archives et rapports mensuels** — retour sur un mois ou deux en arrière : période libre ou mois complet, filtres ligne/équipe, totaux, graphique journalier, comparaison équipes et lignes, export CSV/Excel.

## Indicateurs suivis
Production horaire vs objectif, rebut, arrêts et causes, sécurité, qualité, absences, 5S, plan d'action, passation de quart entre équipes.

## E-mails automatiques
- Objectif horaire non atteint → alerte immédiate au responsable production et à l'équipe concernée (un e-mail par équipe A, B, C).
- Fin de chaque équipe (14:00, 22:00, 06:00) → rapport de l'équipe.
- 06:00 → bilan du jour consolidé, toutes équipes et toutes lignes.
- Configuration SMTP dans la page Admin ; sans SMTP, alertes et rapports sont journalisés dans l'Admin.

## Autres
- Trilingue : العربية / Français / English, sens d'affichage automatique.
- Logo de l'entreprise dans l'en-tête, importé par l'admin, visible partout y compris plein écran et Wallboard.
- Données conservées en base locale avec sauvegarde quotidienne ; rien n'est effacé, d'où les archives mensuelles.
- Accès depuis les postes et écrans de l'usine via l'adresse du PC serveur (port 4400).
- Compte initial admin à personnaliser dès la première connexion.
