# Spoken script

Leadership briefing. Read as continuous speech. The blank lines are pauses, not slides.

This is a three-minute briefing for the leadership of an academic hospital.

Our clinical and non-clinical data now lives in Google Cloud. Encounters, charges, research extracts, and the reports this institution relies on. Much of that data has no lineage. Where lineage exists, it is often incomplete. And where someone completed it, they usually did it by hand.

That is not a filing problem. It is an operational one. When a quality measure, a research cohort, or a finance report moves, we cannot show, with evidence, which source it came from, which pipeline carried it, or which column changed on the way. In this hospital, that question appears in an audit, in a research review, in a payer conversation, and when a leader asks whether a number can be trusted. A spreadsheet of lineage does not survive the next change to a script. And it cannot cover the number of assets we already hold.

What we can say precisely, today, is limited. We do not yet know every pipeline from source to target. Clarity arrives in a cloud bucket overnight. After that, the path may be Data Fusion, a BigQuery load, a Composer workflow, which is Airflow, a stored procedure, or a Dataproc job running Spark. Those paths were built over years. They were not built to declare where the data went.

Google's technical lineage is worth using. It is not complete. Column-level lineage is missing on some of the paths that matter most. And Collibra is where this institution records lineage. A link that lives only in Google Cloud is invisible to the people who govern data in Collibra.

The route between them is OpenLineage. Google can emit an OpenLineage event. Collibra can harvest that same event. The connection is not automatic for the gaps. We have to build the parsers that produce a correct event when Google did not draw the line.

Parsing is the difficult part, and it should stay honest. A plain SQL script can be read. A stored procedure that assembles SQL as text, and runs it dynamically, cannot be read the same way. A Spark job that decides its path while it runs cannot either. If a parser fails and we publish an empty success, we hide the gap. If we guess, we place a false line in Collibra. For clinical and non-clinical assets, both are the wrong outcome.

BigQuery Studio, and Gemini inside it, will help analysts ask questions of the warehouse. They do not replace a governed fact. A fluent answer is not evidence. And it does not, by itself, arrive in Collibra.

The proposal is deliberately narrow. Import the lineage Google already has, and do not redraw it. Where a script, a pipeline, or a Spark job is static, parse it. Where it is dynamic, stop, and say so. Publish only the edges we can defend, as OpenLineage, into Collibra. Anything inferred, including a suggestion from a model, stays a proposal until a steward accepts it.

The aim is not a finer diagram. It is that this hospital can show, for the assets it depends on, where the data came from. And where we honestly do not yet know.
