# Plan de développement de M3ak

Chaque étape doit se terminer par une version testable sur téléphone (Expo Go). Cocher `[x]` quand c'est fait.

## Étape 0 — Fondations
- [x] Projet Expo + TypeScript + Expo Router, lint, tests
- [x] Thème M3ak (bleu `#1f5eff`, cyan `#38e1ff`, jaune `#ffd43b`, fond clair `#f4f6fb`), police Cairo, RTL
- [x] i18n fr / ar
- [x] Schéma Supabase + RLS + données de démo prêts (`supabase/`) — reste à créer le projet Supabase et exécuter le SQL (voir `supabase/README.md`)
- [x] Authentification par e-mail, création d'agence et invitation d'employés par code, rôles (owner/manager/employee) — l'authentification par téléphone reste à faire (pas prioritaire pour l'instant)

## Étape 1 — Flotte (MVP gestion)
- [x] Liste des véhicules avec filtres (disponible, en location, maintenance, à inspecter) — voir `design/02_flotte.png`
- [x] Fiche véhicule : infos, kilométrage, historique, documents (historique/documents en placeholder, arrivent aux étapes 2 et 3)
- [x] Ajout / modification de véhicule

## Étape 2 — Clients, réservations et locations
- [x] Clients (CIN, permis, téléphone, documents photo)
- [x] Calendrier de disponibilité, réservation, départ, retour
- [x] Caution (bloquée / partiellement retenue / retenue / restituée), paiements — le **contrat PDF** reste à faire (nécessite les Edge Functions Supabase, prévu comme un pas à part)

## Étape 3 — Inspection par caméra IA ⭐
- [x] Guide de capture par angle (`design/03_inspection_camera.png`), fonctionnement hors ligne
- [x] Inspection de départ et de retour liées à la location
- [x] Guide de capture complet (24 angles : tour de la voiture, capot, toit, pare-brise, 4 roues, tableau de bord, volant, frein à main, sièges, banquette, plafond, tapis, coffre) avec consigne par angle — migration 0046
- [x] Edge Function `analyze-inspection` (Gemini avec la clé de l'agence) → dommages structurés (zone, type, gravité, confiance, coût estimé, cadre sur la photo), comparaison départ / retour, validation par l'employé — voir `docs/INSPECTION.md`
- [x] Rapport comparatif avant/après, retenue sur caution (proposée par l'IA, validée par l'employé), rapport PDF, partage WhatsApp
- [ ] Vérifier la qualité de détection sur de vraies photos (non vérifiée : aucun test avec une vraie clé Gemini)

## Étape 4 — Tableau de bord et maintenance
- [x] Accueil (`design/01_dashboard.png`) : disponibles, en location, en atelier, à inspecter, revenus, taux d'utilisation
- [x] Échéances de maintenance (vidange, assurance, visite technique, freins) — les **notifications push** restent à faire (nécessitent pg_cron + Edge Function, regroupées avec le reste du travail serveur repoussé)

## Étape 5 — Chat M3ak ⭐
- [x] Écran de chat, Edge Function avec outils sur les données de l'agence — voir `docs/CHAT.md` (migration 0054) ; à vérifier avec une vraie clé Gemini
- [ ] Questions types : qui avait la voiture à une date, prochaine vidange, pourquoi une voiture rapporte moins

## Étape 6 — Intelligence et multi-agences
- [x] Accueil par rôle (propriétaire / responsable / employé) avec indicateurs financiers, flotte, activité, performance et recommandations IA (clé de l'entreprise + accord du propriétaire) — voir `docs/ACCUEIL-RAPPORTS.md`
- [ ] Recommandations IA avancées (demande en hausse par période, prévisions)
- [ ] Plusieurs agences physiques, droits par agence

## Étape 7 — Commercialisation
- [ ] Abonnements (Starter 249 / Pro 499 / Business 899 MAD par mois), quotas d'inspections, essai 30 jours
- [ ] Publication App Store / Google Play (EAS), page de présentation

## Évolution — clients, OCR et conducteurs associés
- [x] Création rapide d'un client par scan du permis (lecture Gemini si activée pour l'entreprise, champs douteux signalés, saisie manuelle possible)
- [x] Console web d'administration M3AK (`admin-web/`) : entreprises, clés OCR, utilisation et coût estimé (migrations 0033-0034)
- [x] Lecture automatique des documents par Gemini avec la clé de l'entreprise + accord du propriétaire ; sans clé : fonction non active, saisie manuelle (migration 0032)
- [x] Documents multiples par client (permis, CIN, passeport, justificatif de domicile, autres), correction / remplacement / suppression selon les droits
- [x] Notes internes confidentielles avec auteur, date et historique
- [x] Conducteurs associés à une réservation (recherche d'un client ou conducteur existant, nouveau conducteur, principal distinct du client, sans doublon)
- [x] Vérification avant départ configurable par l'agence, contrôlée côté serveur, avec confirmation humaine
- [x] Traçabilité réservée au propriétaire : qui a fait quoi (locations, paiements, clients, véhicules, contrats, cautions, entretien, inspections, équipe, réglages), filtres période / employé / type, synthèse par personne, export PDF — voir `docs/TRACABILITE.md` (migration 0036)
- [x] Contrat complet bilingue (14 articles, état des lieux, parties) + signature manuscrite du personnel (profil) et du client (après lecture du contrat) collées dans le PDF — voir `docs/CONTRATS-SIGNATURES.md` (migration 0037)
- [x] Contrat réglable par le propriétaire en un écran simple (interrupteurs, mentions légales, informations en plus, conditions) — migrations 0040 et 0042
- [x] Contrat par défaut au format carnet de location (cadres, paiement, km, carburant, état du véhicule, verso) + éditeur de modèle (modifier, supprimer, ajouter des champs et cadres) — migration 0041
- [x] Système de notifications complet : cloche + page, règles propriétaire / filiale / employé, rappels (retours, retards, entretien, permis), réglages par utilisateur, push (EAS) — voir `docs/NOTIFICATIONS.md` (migration 0053)
- [ ] Faire relire les conditions générales du contrat par un juriste
- [ ] Politique de conservation du journal de traçabilité (durée, purge) — à définir
- [ ] Politique de conservation des documents (durée, purge) — à définir par l'agence
- [ ] Importer un PDF comme document (nécessite `expo-document-picker`) — aujourd'hui : photo ou galerie

- [x] Inspection v2 (tour de la voiture, roues, intérieur, gros plans, carte des dommages, ajout manuel, file d'envoi hors ligne) — migrations 0089 à 0092
- [x] Départ du client en 3 écrans (Documents · État · Paiement et signature), règles d'inspection de l'agence, verrous serveur, encaissement par les employés — migrations 0094 et 0095
- [x] Retour du client (État · Retenue · Clôture), retenue sur la caution calculée par le serveur, rapport PDF scellé — migrations 0096 et 0097
- [ ] **Mini-mission (juste après la partie 3)** : masquer les montants côté SERVEUR aux employés (vue ou fonction pour la location : prix, remise, frais, caution), avec tests SQL. Aujourd'hui l'employé ne voit aucun montant à l'écran, mais le serveur lui renvoie encore les prix de la location.
- [ ] Partie 4 : chat avec preuves ; partie 5 : disponibilités d'une voiture sur une période
- [ ] **Sécurité — ancien bucket `inspection-photos`** : quand plus aucun téléphone n'utilise l'ancienne version de l'application (celle qui envoie les photos d'inspection par l'ancien parcours), passer ce bucket en **ajout seul** comme `inspection-evidence` (supprimer les règles de remplacement et de suppression de `inspection-photos`, ajouter un test dans `supabase/tests/storage-access.test.sql`). Condition de départ : plus aucune ligne récente dans `inspection_photos` (`select max(created_at) from inspection_photos`) et les anciennes inspections consultables en lecture seule.
- [x] Audit de sécurité automatique par catalogue (fonctions, tables, buckets) et correctifs — migrations 0102 à 0106 ; guide des traces `docs/SECURITE-TRACES.md`
