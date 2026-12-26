# Factory Dashboard

**FR** — Tableau de bord de production d'usine en temps réel, local et trilingue (arabe / français / anglais). Zéro dépendance, serveur Node.js intégré, données locales.

**EN** — Real-time factory production dashboard, local and trilingual (Arabic / French / English). Zero dependencies, built-in Node.js server, local data.

**AR** — لوحة متابعة إنتاج المصنع في الوقت الحقيقي، محلية وبثلاث لغات.

## Fonctionnalités / Features

- **3 équipes A/B/C** (06:00 / 14:00 / 22:00), journée de production dès 06:00, lignes de production dynamiques.
- **Affichage global et par ligne** : production horaire vs objectif, graphique des 8 heures de l'équipe en cours, indicateurs du jour (sécurité, qualité, absence, rebut en indicateur).
- **Saisie ligne** : ligne imposée par le compte, équipe imposée par l'heure — chaque responsable ne saisit que sa ligne.
- **Wallboard + Andon** pour l'atelier, rotation automatique, plein écran.
- **Archives et rapports mensuels** : comparaisons lignes/équipes, export CSV/Excel.
- **Rapports e-mail** par équipe (SMTP configurable) : alerte horaire, rapport de quart, rapport du jour.
- **Admin** : lignes, comptes et rôles, logo entreprise, plan d'action.
- Navigation latérale, interface responsive, mode PWA téléphone.
- Comptes et rôles, mots de passe hachés, données locales.

## Installation

Prérequis : [Node.js LTS](https://nodejs.org) sur le PC hôte.

1. Téléchargez le dépôt (Code → Download ZIP) ou clonez-le.
2. Double-cliquez `installer/INSTALLER.bat`.
3. Le navigateur s'ouvre sur `http://localhost:4400/` — connexion `admin` / `admin123`, **à changer dès la première connexion**.
4. Depuis un autre poste du réseau local : `http://IP-DU-PC:4400/`.

Le serveur tourne en arrière-plan sans fenêtre. Raccourci « Factory Dashboard - Arreter » sur le Bureau pour l'arrêter proprement. Mise à jour : relancer l'installateur, le dossier `data/` n'est jamais touché.

Guides complets : [docs/Guide-Installation.md](docs/Guide-Installation.md) · [docs/Guide-Utilisation.md](docs/Guide-Utilisation.md)

## Structure

```
app/        serveur Node.js + interface (aucune dépendance)
installer/  installateur Windows
docs/       guides installation et utilisation (FR)
icons/      icônes PWA
```

## Licence

MIT — voir [LICENSE](LICENSE). Par Kamel Fredj.
