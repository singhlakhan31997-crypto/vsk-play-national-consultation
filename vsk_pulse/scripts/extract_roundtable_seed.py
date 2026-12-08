"""Extract and verify official VSK Roundtable seed JSON from agenda_raw_dump.json."""
from __future__ import annotations

import json
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
DUMP = json.loads((BASE / "agenda_raw_dump.json").read_text(encoding="utf-8"))

# Group metadata with mascot mapping & exact 36 States/UTs + 6 ABs
GROUPS_META = {
    1: {"key": "attendance", "mascot": "attu", "color": "#FFBE45", "leadType": "state"},
    2: {"key": "administration", "mascot": "admi", "color": "#B5A3E8", "leadType": "state"},
    3: {"key": "accreditation", "mascot": "accu", "color": "#F47C68", "leadType": "state"},
    4: {"key": "adaptive_learning", "mascot": "adap", "color": "#75C7E8", "leadType": "state"},
    5: {"key": "assessment", "mascot": "assi", "color": "#91D5AC", "leadType": "state"},
    6: {"key": "artificial_intelligence", "mascot": "aivi", "color": "#D5E77C", "leadType": "institution"},
}

# Parse Working Group Design table (item index with header "Group", "Theme", ...)
wg_table = next(
    x["rows"] for x in DUMP
    if x["type"] == "table" and x["rows"] and x["rows"][0][0] == "Group"
)

groups_by_num: dict[int, dict] = {}
for row in wg_table[1:]:
    g_num = int(row[0].replace("Group", "").strip())
    theme_short = row[1].strip()
    states = [s.strip() for s in row[2].split(",") if s.strip()]
    lead = row[3].strip()
    raw_interventions = [ln.strip() for ln in row[4].splitlines() if ln.strip()]
    interventions = []
    for iv in raw_interventions:
        incomplete = iv.endswith("-") or "*" in iv
        interventions.append({
            "text": iv,
            "incomplete": incomplete,
            "flagNote": "Incomplete entry in source document — flagged for moderator review." if incomplete else "",
        })
    ab = row[5].strip()
    meta = GROUPS_META[g_num]
    groups_by_num[g_num] = {
        "groupNumber": g_num,
        "code": f"G{g_num:02d}",
        "key": meta["key"],
        "name": theme_short,
        "mascot": meta["mascot"],
        "color": meta["color"],
        "leadEntity": lead,
        "leadType": meta["leadType"],
        "autonomousBody": ab,
        "statesUts": states,
        "interventions": interventions,
        "theme": "",
        "challengeStatement": "",
        "questions": [],
        "largerGroupQuestions": [],
        "expectedOutputs": [],
    }

# Parse Draft Questions / Brain food for Groups section directly from docx with exact ilvl nesting
import docx
doc = docx.Document(r"C:\Users\lakha\Downloads\Revised Agenda - Minute to Minute - National Consultation 3.0(1).docx")

p_items = []
for p in doc.paragraphs:
    t = p.text.strip()
    if not t:
        continue
    ilvl = None
    if p._element.pPr is not None and p._element.pPr.numPr is not None and p._element.pPr.numPr.ilvl is not None:
        ilvl = p._element.pPr.numPr.ilvl.val
    p_items.append((t, p.text.rstrip(), ilvl))

start_idx = next(i for i, (t, _, _) in enumerate(p_items) if t == "Draft Questions/ Brain food for Groups") + 1
end_idx = next(i for i, (t, _, _) in enumerate(p_items) if t == "The consultation will seek consensus on:")

cur_g: int | None = None
section = ""
for line, raw_line, ilvl in p_items[start_idx:end_idx]:
    if line.startswith("Group ") and ":" in line:
        g_num = int(line.split(":", 1)[0].replace("Group", "").strip())
        cur_g = g_num
        section = ""
        continue
    if cur_g is None:
        continue
    g = groups_by_num[cur_g]
    if line.startswith("Theme:"):
        g["theme"] = line.split(":", 1)[1].strip()
    elif line == "Challenge Statement":
        section = "challenge"
    elif line == "Discussion Questions":
        section = "questions"
    elif line in ("Question for larger groups", "Questions for larger groups"):
        section = "larger"
    elif line == "Expected Output":
        section = "outputs"
    else:
        if section == "challenge":
            g["challengeStatement"] = (g["challengeStatement"] + " " + line).strip()
        elif section == "questions":
            if ilvl == 1 and g["questions"]:
                g["questions"][-1]["subquestions"].append(line)
            else:
                g["questions"].append({
                    "id": f"g{cur_g}_q{len(g['questions']) + 1}",
                    "order": len(g["questions"]) + 1,
                    "prompt": raw_line.strip(),
                    "subquestions": [],
                })
        elif section == "larger":
            g["largerGroupQuestions"].append(raw_line.strip())
        elif section == "outputs":
            g["expectedOutputs"].append(raw_line.strip())

# Verify 36 States/UTs uniqueness
all_states = []
for g_num in sorted(groups_by_num):
    all_states.extend(groups_by_num[g_num]["statesUts"])

assert len(all_states) == 36, f"Expected 36 States/UTs, got {len(all_states)}"
assert len(set(all_states)) == 36, "Duplicate States/UTs found!"

# Parse National Priority Sessions table
np_table = next(
    x["rows"] for x in DUMP
    if x["type"] == "table" and x["rows"] and x["rows"][0][0] == "Session"
)
national_priorities = []
for r in np_table[1:]:
    incomplete = not r[1].strip() and not r[2].strip()
    national_priorities.append({
        "session": r[0].strip(),
        "keyDiscussionAreas": r[1].strip(),
        "expectedOutcome": r[2].strip(),
        "incomplete": incomplete,
        "flagNote": "No discussion areas/outcomes listed in source table." if incomplete else "",
    })

seed = {
    "sourceDocument": "Revised Agenda - Minute to Minute - National Consultation 3.0(1).docx",
    "eventTitle": "National Workshop on Strengthening Data-Driven School Education Governance through Vidya Samiksha Kendra (VSK) at Guwahati",
    "schedule": {
        "day1Date": "2026-12-18",
        "workingGroupActivity": "11:30 AM to 01:00 PM",
        "knowledgeSharingPresentations": "02:00 PM to 03:15 PM",
        "defaultDiscussionRoundSec": 300,
        "defaultPresentationSlotSec": 600,
    },
    "totalStatesUts": len(all_states),
    "groups": [groups_by_num[i] for i in range(1, 7)],
    "nationalPrioritySessions": national_priorities,
}

out_dir = BASE / "data"
out_dir.mkdir(parents=True, exist_ok=True)
(out_dir / "roundtable_official_seed.json").write_text(
    json.dumps(seed, indent=2, ensure_ascii=False), encoding="utf-8"
)
print("SEED WRITTEN:", out_dir / "roundtable_official_seed.json")
for g in seed["groups"]:
    print(
        f"G{g['groupNumber']} ({g['name']}): lead={g['leadEntity']} ({g['leadType']}), AB={g['autonomousBody']}, "
        f"states={len(g['statesUts'])}, qs={len(g['questions'])}, larger={len(g['largerGroupQuestions'])}, outputs={len(g['expectedOutputs'])}"
    )
