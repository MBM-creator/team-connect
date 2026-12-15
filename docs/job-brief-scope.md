# Job brief scope default

Empty job briefs use the explicitly labelled Scope of Works from the linked
Client Connect accepted quote. Existing text is preserved. The first successful
load saves a scope snapshot; Edit remains available. Every manual save, including
clearing the field, prevents subsequent automatic replacement.

Client Connect extracts scope before transmitting it. Commercial pages, prices,
terms, allowances, monetary figures, option groups and extras are excluded.
Operational quantities and dimensions are retained. If no explicit scope can be
identified safely, the brief stays empty. Quotes without an editor document need
a manual brief; the integration never substitutes a sales qualification or a
different quote. Scopes over 10,000 characters are not silently truncated.

The scope is initialised when a job is opened, for existing and new linked jobs.
Apply the default_job_brief_scope database migration before deploying Team
Connect, and deploy Client Connect's scope feed first. No email, invoice, quote
status or job number is changed by initialisation.

Verification: route tests cover exact job/quote matching, organisation checks,
manual content, deliberately cleared briefs and concurrent manual saves. Database
rollback checks cover one-time initialisation, manual text, manual clear and RPC
role permissions. Client Connect extraction tests cover nested rich text, scope
boundaries, financial data filtering and operational table columns.
