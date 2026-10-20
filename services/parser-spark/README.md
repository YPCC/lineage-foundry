# parser-spark

Not a separate process yet. The sample static PySpark scan lives in the engine and refuses to execute submitted code.

Production preference is the OpenLineage Spark agent on a runtime you own. A static scan is the retrospective fallback. This service is the place that scan moves when it should run as Python beside the SQL parser, still returning fragments rather than writing facts.
