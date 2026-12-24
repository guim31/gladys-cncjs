# CNCjs

Suivez depuis Gladys les fraiseuses CNC, défonceuses et lasers pilotés par
[CNCjs](https://cnc.js.org/) : état de la machine, positions, progression du
travail, temps restant, et déclencheurs de scène quand un travail démarre, se
met en pause, se termine, ou quand la machine passe en alarme. Contrôleurs
Grbl, Smoothieware, TinyG, g2core et Marlin, tels que CNCjs les pilote.

Développée sans le matériel : vos retours sont les bienvenus. Elle a été
testée contre un vrai CNCjs 1.14.2 pilotant un Grbl 1.1 simulé.

> **Sécurité.** Une machine CNC ou un laser peut blesser, mettre le feu ou
> s'abîmer. Gladys ne démarre jamais de travail. Le pilotage à distance
> (pause, reprise, arrêt) est désactivé par défaut : ne l'autorisez que si
> personne ne peut être blessé quand la broche ou le laser redémarre, et ne
> comptez jamais sur Gladys comme arrêt d'urgence : utilisez celui de la
> machine.

## Prérequis

- Un CNCjs récent (testé avec la 1.14.2 ; l'API utilisée existe depuis 2019), joignable depuis Gladys sur votre réseau (port
  8000 par défaut).
- Le port série de votre machine **ouvert dans CNCjs** (widget Connexion,
  puis Ouvrir). Il reste ouvert quand vous fermez le navigateur. L'intégration
  ne lit que les ports que CNCjs a ouverts : elle n'en ouvre ni n'en ferme
  aucun.
- Si CNCjs a des comptes utilisateurs (Paramètres, Comptes utilisateurs), un
  nom d'utilisateur et son mot de passe. Sans compte, rien n'est nécessaire.

## Configuration

| Champ                             | Rôle                                                                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Adresse de CNCjs                  | L'adresse avec laquelle vous ouvrez CNCjs : `192.168.1.20` (le port 8000 est ajouté), `192.168.1.20:8080`, ou une adresse `http://…` complète derrière un proxy inverse. |
| Nom d'utilisateur, mot de passe   | Seulement si CNCjs a des comptes utilisateurs.                                                                                                                           |
| Autoriser pause, reprise et arrêt | Désactivé par défaut (lecture seule). Activé : bouton pause de l'appareil, boutons du widget et action de scène.                                                         |
| Langue                            | Langue des noms des fonctionnalités (fixés à l'ajout de l'appareil) et des textes créés par l'intégration.                                                               |

**Tester la connexion** liste les machines connectées dans CNCjs, leur état et
leur travail.

L'intégration lit CNCjs toutes les 2 secondes (quelques kilo-octets sur votre
réseau) tant qu'il répond, toutes les 10 secondes sinon. CNCjs n'a pas de
quota.

## L'appareil machine

Chaque port série ouvert dans CNCjs devient un appareil dans l'onglet
Découverte, nommé d'après le port (`CNCjs ttyUSB0`). Une machine éteinte (port
fermé) garde son appareil : il affiche Déconnectée. Utilisez dans CNCjs le
chemin `/dev/serial/by-id/…` du port si votre machine passe parfois de
`ttyUSB0` à `ttyUSB1` : l'appareil suit le chemin du port.

| Fonctionnalité                     | Contenu                                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| État                               | Au repos, En marche, En pause, Déplacement manuel, Alarme, Porte ouverte, Prise d'origine, Mode vérification, Veille, Déconnectée |
| Fichier G-code                     | Nom du fichier chargé                                                                                                             |
| Connectée à CNCjs                  | 1 tant que CNCjs a le port ouvert                                                                                                 |
| Progression du travail             | Pourcentage des lignes acquittées par le contrôleur ; 100 % une fois achevé                                                       |
| Lignes envoyées, Lignes du travail | Lignes envoyées par CNCjs et taille du travail                                                                                    |
| Temps écoulé, Temps restant        | En minutes ; temps restant estimé par CNCjs                                                                                       |
| Position machine X, Y, Z           | En millimètres (convertis quand Grbl travaille en pouces)                                                                         |
| Position de travail X, Y, Z        | En millimètres                                                                                                                    |
| Pause                              | Seulement avec le pilotage à distance autorisé : met en pause le travail en cours                                                 |

Pendant que la machine bouge, les positions et le compteur de lignes sont
envoyés toutes les 15 secondes au plus (Gladys accepte 300 états par minute) ;
ils partent aussitôt qu'elle s'arrête.

## Widget du tableau de bord

**Machine CNCjs** affiche la progression du travail, le temps restant et la
position de travail en tuiles en direct, l'état, le fichier, la raison de la
pause (pause du programme M0, changement d'outil M6, erreur, porte), les
lignes, le temps écoulé et l'heure de fin prévue. Avec le pilotage à distance
autorisé, il propose les boutons utiles : Pause et Arrêter pendant le travail,
Reprendre et Arrêter en pause. Reprendre et Arrêter demandent une
confirmation. Les tuiles de position et les boutons peuvent être masqués dans
les réglages du widget.

## Déclencheurs de scène

| Déclencheur       | Quand                                                    | Filtres                                                                     | Variables                                               |
| ----------------- | -------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------- |
| Travail démarré   | Un travail démarre                                       | Machine                                                                     | machine, file                                           |
| Travail terminé   | Un travail se termine                                    | Machine, issue (achevé, arrêté, interrompu)                                 | machine, file, outcome, duration, duration_minutes      |
| Travail en pause  | Un travail est mis en pause, ou retenu par le contrôleur | Machine, raison (utilisateur, programme, changement d'outil, erreur, porte) | machine, file, reason, message (ligne G-code ou erreur) |
| Machine en alarme | Le contrôleur passe en alarme                            | Machine                                                                     | machine, file                                           |

« Interrompu » signifie que le port série s'est fermé pendant le travail
(machine éteinte, câble débranché). Une courte coupure réseau entre Gladys et
CNCjs n'est pas un événement : le travail est comparé de nouveau quand CNCjs
répond.

## Actions de scène

**Mettre en pause, reprendre ou arrêter un travail CNC** (pilotage à distance
autorisé seulement) : la pause est le bouton Pause de CNCjs (un feed hold), la
reprise son bouton Reprendre (un cycle start), l'arrêt son bouton Stop (feed
hold, puis reset logiciel). L'action échoue, avec un message, quand il n'y a
rien à mettre en pause, reprendre ou arrêter, quand la machine est en alarme
ou sa porte ouverte, ou quand CNCjs n'affiche pas le résultat sous 5
secondes.

## Exemples de scènes

- Travail démarré : allumer l'aspiration et l'éclairage de l'atelier. Travail
  terminé : les éteindre deux minutes plus tard.
- Travail en pause pour la raison « changement d'outil » : envoyer un message
  « Changez l'outil de {{machine}} ».
- Machine en alarme : envoyer un message, et couper la prise de l'assistance
  d'air du laser.

## Dépannage

- **CNCjs ne répond pas** : vérifiez l'adresse dans un navigateur depuis la
  machine de Gladys. CNCjs écoute sur toutes les adresses quand il est lancé
  avec `--host 0.0.0.0`.
- **CNCjs a refusé l'adresse de Gladys** : CNCjs n'accepte que les adresses
  de réseau privé, sauf si l'accès distant est autorisé dans ses réglages.
- **CNCjs a refusé le nom d'utilisateur ou le mot de passe** : le compte doit
  être activé dans CNCjs (Paramètres, Comptes utilisateurs).
- **Aucun appareil** : ouvrez le port série de la machine dans CNCjs, puis
  lancez une recherche dans l'onglet Découverte.
- **Une commande échoue avec « CNCjs n'a pas confirmé »** : regardez la
  machine et la console de CNCjs avant de réessayer.
- Journaux : dans Gladys, Intégrations, CNCjs, Journaux. `LOG_LEVEL=debug`
  affiche chaque lecture.

## Limites

- Ni démarrage de travail, ni déplacement manuel, ni prise d'origine, ni
  G-code depuis Gladys, volontairement.
- X, Y et Z seulement (pas d'axes rotatifs A, B, C).
- La pause et l'arrêt agissent comme les boutons de CNCjs, qui dépendent du
  contrôleur : Grbl et TinyG retiennent le mouvement aussitôt (l'arrêt
  réinitialise ensuite le contrôleur) ; Smoothieware se suspend à la pause,
  mais son arrêt laisse finir les mouvements déjà envoyés ; Marlin arrête
  seulement d'envoyer des lignes, les mouvements déjà envoyés se terminent,
  broche ou laser allumé.
- Un arrêt pendant les tout derniers mouvements d'un travail peut être compté
  comme achevé : CNCjs tient un travail pour fini dès que le contrôleur a
  acquitté sa dernière ligne.
- Marlin ne donne ni état ni position machine : son état vient du travail.
- L'intégration interroge CNCjs : un événement de moins de 2 secondes (une
  pause aussitôt reprise) peut passer inaperçu.
- Testée avec un Grbl simulé, pas avec une vraie machine : vos retours sont
  les bienvenus.

Sans lien avec le projet CNCjs.
