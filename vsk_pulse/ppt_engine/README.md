# VSK Roundtable rendering starter
Python 3.10+, pip install -r requirements.txt

Run: `python engine.py sample.json output.pptx`

Integration: `from engine import build; build(payload, output_path)`.
Map existing q_summaries into sample.json structure. Each finding is an object with text and source_ids; contributions must contain id, question_id, state, text. Supply only eligible records. All question IDs must match. Optional question arrays: tools, challenges, kpis, outcomes, practices, recommendations, workflow. Optional top-level expected_outputs and recommendations use same evidence format. Set demo=false for real data; approved only after coordinator approval. Never pass raw personal/student data into public decks; appendix notes contain original supplied text. Sanitize upstream.

Original cover retained from supplied reference; body uses editable native shapes, reference-inspired palette and Calibri. Sample uses four synthetic contributions, two synthetic questions and user-reported 33 officials, not the 115 actual pointers. Source ID validation is structural, not semantic verification. AI consolidation, database adapter, approval authorization, duration control, native charts/tables, and production overflow testing remain integration tasks. No API calls. Appendix may be lengthy; export separately for stage use in production.
