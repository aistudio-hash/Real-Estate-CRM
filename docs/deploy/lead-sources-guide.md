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

## Google Sheet that keeps filling up (Meta's sheet integration, Zapier, or by hand): automatic

Leads added to a Google Sheet reach the FMS on their own, within seconds, through a small Apps Script in that sheet:

1. In the FMS, **Lead sources → Connect a source**, pick where the sheet's leads come from (for example **Meta Ads**) and
   press **Create address**. The next screen has **Copy script** and **Download .gs file**: the script is made for that
   source, with its address and secret already inside, so there is nothing to fill in.
2. In the sheet: **Extensions → Apps Script**. Paste the script in place of everything, then save.
3. Pick **setup** in the function list and press **Run**, then allow access. It adds an "On change" trigger and a 1-minute
   safety net, and sends any rows already there.

The script can only be made on that screen, because the secret is never shown again. For a new script later, turn the
source off and connect it again.

Each row gets a note in a new **Sent to FMS** column ("Sent 14 Dec, 12:40" or "Skipped … needs a mobile number (with
its country code if outside India)"), so nothing is sent twice. Clear a note to send that row again. The first row must have the column names: a name
column (or first and last name) and a phone column; email, project and message are optional. Remove any older timer
(for example one that ran another sync function) so two scripts don't send the same rows.

## A file, once (CSV, Excel, a Google Sheet download, Meta's Leads Center export)

**Lead sources → Import from file** (business admin or sales manager). Pick the source, choose the file, check the preview,
and press Import. Up to 2,000 rows at a time. Meta's Leads Center "Download CSV" works as it is. For a Google Sheet use
**File → Download → CSV** or **Microsoft Excel (.xlsx)**. Rows already in the FMS are added to the lead's history, not copied.
