/** Modèles de départ des documents légaux (Markdown restreint + variables {{company.*}}). */

export const TEMPLATES = {
  mentions: {
    FR: {
      title: "Mentions légales",
      body: `## Éditeur du site

Le site est édité par **{{company.name}}**, {{company.legalForm}}.

- Immatriculation : {{company.registration}}
- Siège : {{company.address}}
- Contact : [{{company.email}}](mailto:{{company.email}})

## Directeur de la publication

{{company.director}}

## Hébergement

Le site est hébergé par **{{company.hostName}}**, {{company.hostAddress}}.

## Propriété intellectuelle

L'ensemble des contenus du site (textes, visuels, logos, code) est protégé par le droit de la propriété intellectuelle. Toute reproduction, représentation ou adaptation, totale ou partielle, sans autorisation écrite préalable de {{company.name}} est interdite.

## Données personnelles

Les données transmises via le formulaire de contact sont utilisées uniquement pour répondre à votre demande. Conformément au RGPD et à la loi Informatique et Libertés, vous disposez d'un droit d'accès, de rectification, d'effacement, d'opposition et de limitation du traitement. Pour l'exercer, écrivez à [{{company.email}}](mailto:{{company.email}}). Plus d'informations dans notre [politique de confidentialité](/confidentialite).

## Cookies

Ce site n'utilise aucun cookie de suivi ni traceur publicitaire. La langue choisie est mémorisée localement dans votre navigateur, sans transmission à des tiers.

## Responsabilité

{{company.name}} s'efforce de fournir des informations exactes et à jour mais ne peut garantir l'absence d'erreurs. Les liens vers des sites tiers n'engagent pas sa responsabilité quant à leur contenu.
`,
    },
    EN: {
      title: "Legal notice",
      body: `## Publisher

This website is published by **{{company.name}}**, {{company.legalForm}}.

- Registration: {{company.registration}}
- Registered office: {{company.address}}
- Contact: [{{company.email}}](mailto:{{company.email}})

## Publication director

{{company.director}}

## Hosting

The website is hosted by **{{company.hostName}}**, {{company.hostAddress}}.

## Intellectual property

All content on this website (texts, visuals, logos, code) is protected by intellectual property law. Any reproduction, representation or adaptation, in whole or in part, without the prior written consent of {{company.name}} is prohibited.

## Personal data

Data submitted through the contact form is used solely to answer your request. Under the GDPR you have the right to access, rectify, erase, object to and restrict the processing of your data. To exercise these rights, write to [{{company.email}}](mailto:{{company.email}}). More information in our [privacy policy](/confidentialite).

## Cookies

This website does not use tracking cookies or advertising trackers. Your language choice is stored locally in your browser and is never sent to third parties.

## Liability

{{company.name}} strives to provide accurate and up-to-date information but cannot guarantee the absence of errors. Links to third-party websites do not engage its responsibility for their content.
`,
    },
  },

  terms: {
    FR: {
      title: "Conditions d'utilisation",
      body: `## Objet

Les présentes conditions encadrent l'utilisation du site édité par **{{company.name}}**. En naviguant sur le site, vous les acceptez.

## Accès au site

Le site est accessible gratuitement. {{company.name}} peut le modifier, le suspendre ou l'interrompre à tout moment, notamment pour maintenance, sans préavis ni indemnité.

## Utilisation acceptable

Vous vous engagez à ne pas :

- perturber le fonctionnement du site ou tenter d'y accéder de manière non autorisée ;
- utiliser le formulaire de contact pour envoyer des messages illicites, abusifs ou publicitaires non sollicités ;
- extraire de manière automatisée le contenu du site.

## Propriété intellectuelle

Les contenus du site restent la propriété de {{company.name}}. Aucune licence ne vous est concédée, sauf pour un usage personnel de consultation.

## Limitation de responsabilité

Les informations du site sont fournies à titre indicatif. {{company.name}} ne saurait être tenue responsable des dommages résultant de l'utilisation du site ou de l'impossibilité d'y accéder.

## Données personnelles

Le traitement de vos données est décrit dans la [politique de confidentialité](/confidentialite).

## Droit applicable

Les présentes conditions sont soumises au droit applicable au siège de {{company.name}}. En cas de litige, une solution amiable sera recherchée avant toute action judiciaire.

## Contact

Pour toute question : [{{company.email}}](mailto:{{company.email}}).
`,
    },
    EN: {
      title: "Terms of use",
      body: `## Purpose

These terms govern the use of the website published by **{{company.name}}**. By browsing the website you accept them.

## Access

The website is free to access. {{company.name}} may modify, suspend or discontinue it at any time, in particular for maintenance, without notice or compensation.

## Acceptable use

You agree not to:

- disrupt the operation of the website or attempt unauthorised access;
- use the contact form to send unlawful, abusive or unsolicited promotional messages;
- scrape the content of the website by automated means.

## Intellectual property

The content of the website remains the property of {{company.name}}. No licence is granted other than for personal browsing.

## Limitation of liability

Information on the website is provided for guidance only. {{company.name}} cannot be held liable for damages resulting from the use of, or inability to access, the website.

## Personal data

How your data is processed is described in the [privacy policy](/confidentialite).

## Governing law

These terms are governed by the law applicable at the registered office of {{company.name}}. In case of dispute, an amicable solution will be sought before any legal action.

## Contact

For any question: [{{company.email}}](mailto:{{company.email}}).
`,
    },
  },

  sales: {
    FR: {
      title: "Conditions générales de vente",
      body: `## Champ d'application

Les présentes conditions générales de vente s'appliquent à toute prestation de services (développement, conseil, audit, architecture, gestion de projet, formation) fournie par **{{company.name}}**, {{company.legalForm}}, {{company.address}}, à un client professionnel. Toute commande implique l'acceptation sans réserve de ces conditions.

## Devis et commande

Chaque prestation fait l'objet d'un devis écrit précisant le périmètre, les livrables, le calendrier et le prix. Le devis est valable 30 jours. La commande est ferme après signature ou acceptation écrite du devis.

## Prix et paiement

Les prix sont exprimés hors taxes. Sauf mention contraire au devis, les factures sont payables à 30 jours à compter de leur date d'émission. Tout retard de paiement entraîne de plein droit des pénalités de retard au taux légal en vigueur, ainsi qu'une indemnité forfaitaire pour frais de recouvrement.

## Exécution de la prestation

{{company.name}} s'engage à mettre en oeuvre les moyens nécessaires à la bonne exécution de la prestation, avec diligence et selon les règles de l'art. Le client s'engage à fournir en temps utile les informations, accès et validations nécessaires. Les délais sont indicatifs tant que le client n'a pas rempli ses obligations.

## Modifications du périmètre

Toute demande hors périmètre fait l'objet d'un avenant au devis, avec ajustement du prix et des délais.

## Propriété intellectuelle

Sauf stipulation contraire, les droits sur les livrables sont cédés au client après paiement intégral du prix. {{company.name}} conserve la propriété de ses outils, méthodes et composants préexistants.

## Confidentialité

Chaque partie garde confidentielles les informations de l'autre partie dont elle a connaissance pendant la prestation, pendant la durée du contrat et deux ans après son terme.

## Responsabilité

{{company.name}} est tenue d'une obligation de moyens. Sa responsabilité est limitée aux dommages directs et plafonnée au montant hors taxes perçu au titre de la prestation concernée.

## Résiliation

Chaque partie peut résilier la prestation en cas de manquement grave de l'autre partie non corrigé dans un délai de 15 jours après mise en demeure écrite. Les prestations déjà réalisées restent dues.

## Données personnelles

Chaque partie respecte la réglementation applicable à la protection des données personnelles. Voir la [politique de confidentialité](/confidentialite).

## Droit applicable et litiges

Les présentes conditions sont soumises au droit applicable au siège de {{company.name}}. À défaut d'accord amiable, le litige sera porté devant les tribunaux compétents de ce lieu.

## Contact

[{{company.email}}](mailto:{{company.email}})
`,
    },
    EN: {
      title: "General terms of sale",
      body: `## Scope

These general terms of sale apply to all services (development, consulting, audit, architecture, project management, training) provided by **{{company.name}}**, {{company.legalForm}}, {{company.address}}, to business customers. Placing an order implies unreserved acceptance of these terms.

## Quotes and orders

Each service is the subject of a written quote stating the scope, deliverables, schedule and price. A quote is valid for 30 days. The order is binding once the quote is signed or accepted in writing.

## Prices and payment

Prices are stated excluding taxes. Unless the quote says otherwise, invoices are payable within 30 days of the invoice date. Late payment automatically incurs late-payment interest at the statutory rate, plus a fixed recovery fee.

## Performance of services

{{company.name}} will use the necessary means to perform the services diligently and in accordance with professional standards. The customer undertakes to provide in due time the information, access and approvals required. Deadlines are indicative until the customer has fulfilled its obligations.

## Changes to scope

Any request outside the agreed scope is handled by an amendment to the quote, with adjusted price and deadlines.

## Intellectual property

Unless otherwise agreed, rights to deliverables are transferred to the customer upon full payment. {{company.name}} retains ownership of its pre-existing tools, methods and components.

## Confidentiality

Each party keeps the other party's information confidential during the services, for the duration of the contract and for two years after its end.

## Liability

{{company.name}} is bound by an obligation of means. Its liability is limited to direct damages and capped at the amount, excluding taxes, received for the service concerned.

## Termination

Either party may terminate the services in case of a serious breach by the other party left uncorrected 15 days after written notice. Services already performed remain payable.

## Personal data

Each party complies with the applicable data protection regulations. See the [privacy policy](/confidentialite).

## Governing law and disputes

These terms are governed by the law applicable at the registered office of {{company.name}}. Failing an amicable agreement, the dispute will be brought before the competent courts of that place.

## Contact

[{{company.email}}](mailto:{{company.email}})
`,
    },
  },

  privacy: {
    FR: {
      title: "Politique de confidentialité",
      body: `## Responsable du traitement

**{{company.name}}**, {{company.address}}. Contact : [{{company.email}}](mailto:{{company.email}}).

## Données collectées

- **Formulaire de contact** : identité, organisation, adresse e-mail, type de mission et message que vous nous transmettez. Ces données servent uniquement à répondre à votre demande. Votre adresse IP n'est pas enregistrée avec votre demande.
- **Mesure d'audience** : à chaque visite, notre serveur enregistre la date et l'heure, la page, la langue, le site d'origine s'il est transmis, le pays indiqué par le réseau de diffusion, l'adresse IP et le navigateur. Ces données ne sont pas associées au formulaire de contact.

## Finalités et bases légales

- Répondre à vos demandes (intérêt légitime, mesures précontractuelles).
- Établir des statistiques de fréquentation et sécuriser le site (intérêt légitime).

## Durées de conservation

Demandes de contact : le temps nécessaire à leur traitement, puis suppression. Journaux de visite : 30 jours.

## Destinataires

Vos données ne sont ni vendues ni cédées. Elles sont traitées par {{company.name}} et par ses prestataires techniques strictement nécessaires (hébergement : {{company.hostName}} ; envoi d'e-mails).

## Cookies et traceurs

Aucun cookie, aucun traceur publicitaire ni outil d'analyse tiers. Votre choix de langue est mémorisé localement dans votre navigateur.

## Vos droits

Vous pouvez demander l'accès, la rectification, l'effacement, la limitation ou l'opposition au traitement de vos données, ainsi que leur portabilité, en écrivant à [{{company.email}}](mailto:{{company.email}}). Vous pouvez aussi introduire une réclamation auprès de l'autorité de protection des données compétente.
`,
    },
    EN: {
      title: "Privacy policy",
      body: `## Data controller

**{{company.name}}**, {{company.address}}. Contact: [{{company.email}}](mailto:{{company.email}}).

## Data collected

- **Contact form**: identity, organisation, email address, mission type and message you send us. This data is used solely to answer your request. Your IP address is not stored with your request.
- **Audience measurement**: on each visit our server records the date and time, page, language, referring site when sent, country indicated by the delivery network, IP address and browser. This data is not linked to the contact form.

## Purposes and legal bases

- Answering your requests (legitimate interest, pre-contractual measures).
- Producing visit statistics and securing the website (legitimate interest).

## Retention

Contact requests: as long as needed to process them, then deleted. Visit logs: 30 days.

## Recipients

Your data is never sold or shared. It is processed by {{company.name}} and by strictly necessary technical providers (hosting: {{company.hostName}}; email delivery).

## Cookies and trackers

No cookies, no advertising trackers and no third-party analytics tools. Your language choice is stored locally in your browser.

## Your rights

You may request access, rectification, erasure, restriction or objection to the processing of your data, as well as portability, by writing to [{{company.email}}](mailto:{{company.email}}). You may also lodge a complaint with the competent data protection authority.
`,
    },
  },
};
