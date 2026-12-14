# Connecting lead sources

Every source posts to its own private address in the FMS. As the business admin, open **Lead sources → Connect a source**,
pick the source and copy the **address** and **secret key**. The key is shown only once. Leads arrive within seconds and
are shared with the team by the "take turns" rule. A number the FMS already has is added to that lead's history, not copied.

## Google Ads lead forms (direct)

1. In the FMS, connect **Google Ads** and copy the address and key.
2. In Google Ads, open the lead form asset, then **Lead delivery → Webhook integration**.
3. Paste the address as the **Webhook URL** and the secret key as the **Key**.
4. Press **Send test data**. Google should report success. The test checks the address and key and doesn't create a lead.

Google sends name, phone and e-mail. Ask for the phone number in the form, because a lead needs an Indian mobile number.

## Meta (Facebook and Instagram) lead forms, through n8n

Meta sends only a lead's id, and reading the lead needs a Meta app with Meta's approval. Until that's set up, your existing
n8n does the reading:

1. In the FMS, connect **Meta Ads** and copy the address and key.
2. In n8n, make a workflow:
   - **Facebook Lead Ads Trigger**: sign in with a Facebook account that's an admin of the Page, then pick the Page and form.
   - **HTTP Request**: method `POST`, URL = the FMS address, header `Authorization` = `Bearer <secret key>`, JSON body:
     ```json
     { "name": "{{ $json.full_name }}", "phone": "{{ $json.phone_number }}", "email": "{{ $json.email }}",
       "project": "<project name in the FMS>", "message": "Meta form {{ $json.form_name }}" }
     ```
     The field names depend on the form's questions, so check them on the trigger's sample output.
3. Turn the workflow on, then submit the form once with Meta's **Lead Ads Testing Tool**. The lead should show under Leads.

Store the secret key in an n8n credential (Header Auth), not typed into the node. A direct Meta connection, without n8n, can
come later once a Meta app passes review for lead access.

## 99acres, MagicBricks, Housing.com

Each portal sends leads to a CRM on request:

1. In the FMS, connect the portal and copy the address and key.
2. Write to the portal's account manager. Ask them to **push leads to our CRM** at the address, with the header
   `Authorization: Bearer <secret key>`, and these JSON fields: `name`, `phone`, `email`, `project`, `message`.
3. If a portal only offers e-mail alerts, an n8n workflow can read those e-mails (**Email Trigger (IMAP)**, then extract
   name and phone, then **HTTP Request** as in the Meta steps).

## Your website and website chat

They post from the website's **server** with the same address and key. Never put the key in the page's own code, because
anyone could read it there.

## Crocodial

Crocodial isn't connected with an address. It has its own card on the Lead sources page (see "Crocodial staff calls" in
`plan2-switch-over.md`).
