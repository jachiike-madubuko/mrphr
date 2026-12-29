#!/usr/bin/env python3
"""Lint a résumé or cover letter draft for Jachiike Madubuko before he sees it.

Usage:
    python3 lint.py DRAFT.md [--posting POSTING.txt] [--numbers confirmed-numbers.md]
                    [--type resume|cover|auto] [--strict]

Exit code 0 = PASS (no FAIL findings), 1 = FAIL, 2 = usage error.
FAIL findings break one of Jah's rules. WARN findings need a human look but do not fail the draft.
--strict turns warnings into failures.
"""
import argparse
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

BANNED = [
    "spearheaded", "spearhead", "leveraged", "leverage", "leveraging", "orchestrated", "orchestrate",
    "utilized", "utilize", "utilizing", "championed", "champion", "synergized", "synergy", "cross-functional synergy",
    "dynamic", "robust", "innovative", "cutting-edge", "cutting edge", "passionate",
    "results-driven", "results driven", "results-oriented", "results oriented",
    "detail-oriented", "detail oriented", "proven track record", "self-starter", "self starter",
    "thought leader", "seasoned", "comprehensive", "facilitate", "facilitated", "facilitating",
    "delve", "harness", "harnessed", "seamless", "seamlessly", "transformative", "pivotal",
    "game-changer", "game changer", "revolutionize", "revolutionized", "unlock", "testament",
    "landscape", "tapestry", "fast-paced environment", "fast paced environment", "diverse range of",
]
VAGUE_WARN = ["strategic", "strategically"]

RESULT_PATTERNS = [
    r"\bresulting in\b", r"\bwhich resulted in\b", r"\bresulted in\b", r"\bleading to\b",
    r"\bwhich led to\b",
]

# Specific product, vendor or system names. Allowed only if the posting names them.
TOOL_NAMES = [
    "Oracle Simphony", "Simphony", "Airtable", "Sysco", "Reeco", "Bubble.io", "Bubble",
    "Salesforce", "PostgreSQL", "Postgres", "Microsoft Office", "Microsoft Excel", "Excel",
    "Outlook", "Opera", "Fosse", "Marriott", "Toast", "Aloha", "Square", "Clover", "HotSchedules",
    "7shifts", "When I Work", "ADP", "Paycom", "UKG", "Kronos", "QuickBooks", "SAP", "Workday",
    "Scrapy", "BigQuery", "Streamlit", "Miro", "Selenium", "Python", "SQL", "Tableau", "HubSpot",
    "Zendesk", "Slack", "Asana", "Trello", "Jira", "Notion", "Google Sheets", "Google Workspace",
    "ChatGPT", "OpenAI", "Dayforce", "OnQ", "Lightspeed", "TouchBistro",
]
# "Marriott" is also the employer name (Courtyard by Marriott), so it is never treated as a tool.
TOOL_SKIP = {"Marriott"}

LABEL_WORDS = r"(?:part[- ]time|full[- ]time|temporary|seasonal|contract|remote|hybrid|on[- ]site|overnight|per diem|prn)"

WORD_NUMBERS = {
    "one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7",
    "eight": "8", "nine": "9", "ten": "10", "twice": "twice", "doubled": "doubled",
    "tripled": "tripled", "half": "half", "dozen": "dozen",
}

MONTHS = r"(?:January|February|March|April|May|June|July|August|September|October|November|December)"


class Finding:
    def __init__(self, level, rule, line, text):
        self.level, self.rule, self.line, self.text = level, rule, line, text


def strip_comments(text):
    """Remove HTML comments but keep line numbering."""
    def repl(m):
        return "\n" * m.group(0).count("\n")
    return re.sub(r"<!--.*?-->", repl, text, flags=re.S)


def load_numbers(path):
    allowed, never, ask = set(), set(), []
    section = None
    for raw in open(path, encoding="utf-8"):
        line = raw.strip()
        if line.startswith("#"):
            low = line.lower()
            if "never use" in low:
                section = "never"
            elif "ask jah" in low:
                section = "ask"
            elif "allowed" in low:
                section = "allowed"
            continue
        m = re.match(r"^-\s+(\S+)", line)
        if not m:
            continue
        tok = norm_number(m.group(1))
        if section == "allowed":
            allowed.add(tok)
        elif section == "never":
            never.add(tok)
        elif section == "ask":
            ask.append(line[2:])
    return allowed, never, ask


def norm_number(tok):
    t = tok.strip().lower().rstrip(".,;:)")
    t = t.replace(",", "")
    t = t.replace("–", "-")
    return t


def detect_type(path, text, forced):
    if forced != "auto":
        return forced
    if "cover" in os.path.basename(path).lower() or re.search(r"^Dear\b", text, re.M):
        return "cover"
    return "resume"


def is_address_line(line):
    s = line.strip()
    if re.match(r"^\d+\s+[A-Za-z]", s) and not s.startswith("- "):
        return True
    if re.search(r"\b[A-Z]{2}\s+\d{5}\b", s):
        return True
    return False


def is_date_line(line):
    return bool(re.match(r"^\s*" + MONTHS + r"\s+\d{1,2},\s+\d{4}\s*$", line))


def check_banned(lines, out):
    for i, line in enumerate(lines, 1):
        low = line.lower()
        for w in BANNED:
            if re.search(r"(?<![\w-])" + re.escape(w) + r"(?![\w-])", low):
                out.append(Finding("FAIL", "banned-word", i, f'"{w}"'))
        for w in VAGUE_WARN:
            if re.search(r"\b" + w + r"\b", low):
                out.append(Finding("WARN", "vague-word", i, f'"{w}" (banned when vague)'))


def check_name(lines, out):
    for i, line in enumerate(lines, 1):
        if re.search(r"\bJah\b", line):
            out.append(Finding("FAIL", "nickname", i, '"Jah" used; the name is "Jachiike Madubuko" only'))
        m = re.search(r"Jachiike\s+[\"\u201c'(]\s*\w+", line)
        if m:
            out.append(Finding("FAIL", "nickname", i, f'nickname in name: "{m.group(0)}"'))


def check_resulting(lines, out):
    for i, line in enumerate(lines, 1):
        for p in RESULT_PATTERNS:
            m = re.search(p, line, re.I)
            if m:
                out.append(Finding("WARN", "resulting-in", i,
                                   f'"{m.group(0)}": rephrase as XYZ (accomplished X, as measured by Y, by doing Z)'))
        if re.match(r"^\s*[-*•]\s+", line) and not re.search(r"\d|NEEDS_DATA", line):
            out.append(Finding("WARN", "xyz-metric", i,
                               "bullet has no confirmed number (Y); add one from confirmed-numbers.md or [NEEDS_DATA: metric?]"))


def check_tools(lines, posting, out):
    post = posting.lower() if posting is not None else None
    for i, line in enumerate(lines, 1):
        for tool in TOOL_NAMES:
            if tool in TOOL_SKIP:
                continue
            if re.search(r"(?<![\w.])" + re.escape(tool) + r"(?![\w])", line, re.I):
                # Skip a shorter name contained in a longer match on the same spot.
                if any(t != tool and tool.lower() in t.lower() and re.search(re.escape(t), line, re.I) for t in TOOL_NAMES):
                    continue
                if post is None:
                    out.append(Finding("WARN", "tool-name", i, f'"{tool}": no posting given; keep only if the posting lists it'))
                elif tool.lower() not in post:
                    out.append(Finding("FAIL", "tool-name", i, f'"{tool}" is not named in the posting; describe it generically'))


def check_labels(lines, out):
    for i, line in enumerate(lines, 1):
        for m in re.finditer(r"\(([^)]*)\)", line):
            if re.search(LABEL_WORDS, m.group(1), re.I):
                out.append(Finding("FAIL", "posting-label", i, f'posting label copied: "({m.group(1)})"'))
        if re.search(r"\blisted as\b", line, re.I):
            out.append(Finding("FAIL", "posting-label", i, '"listed as": copied posting title wording'))


def check_placeholders(lines, out):
    for i, line in enumerate(lines, 1):
        for m in re.finditer(r"\[(NEEDS_DATA|PENDING NUMBER|PENDING|BLANK|TODO|TBD|confirm)[^\]]*\]", line, re.I):
            out.append(Finding("FAIL", "placeholder", i, f'unfilled marker {m.group(0)}'))


NUM_RE = re.compile(r"\$?\d[\d,]*(?:\.\d+)?(?:\s*[kK](?![A-Za-z]))?(?:\+)?%?")


def check_numbers(lines, allowed, never, out):
    for i, line in enumerate(lines, 1):
        if is_address_line(line) or is_date_line(line):
            continue
        clean = re.sub(r"\[(?:phone|email)\]", "", line)
        clean = re.sub(r"https?://\S+", "", clean)
        seen_spans = []
        for m in NUM_RE.finditer(clean):
            tok = norm_number(m.group(0).replace(" ", ""))
            if not tok or tok in {"$", "%"}:
                continue
            bare = tok.lstrip("$").rstrip("%+k")
            if re.fullmatch(r"(19|20)\d{2}", bare) and not tok.startswith("$") and "%" not in tok:
                continue
            seen_spans.append(tok)
            if tok in never or bare in never:
                out.append(Finding("FAIL", "unconfirmed-number", i, f'"{m.group(0).strip()}" is on the never-use list'))
            elif tok not in allowed:
                out.append(Finding("FAIL", "unknown-number", i,
                                   f'"{m.group(0).strip()}" is not in confirmed-numbers.md; confirm with Jah or cut it'))
        # slash pairs like 19/20
        for m in re.finditer(r"\b(\d+)\s*/\s*(\d+)\b", clean):
            pair = f"{m.group(1)}/{m.group(2)}"
            if pair in never:
                out.append(Finding("FAIL", "unconfirmed-number", i, f'"{pair}" is on the never-use list'))
        for w, val in WORD_NUMBERS.items():
            if re.search(r"\b" + w + r"\b", clean, re.I):
                if val in never:
                    out.append(Finding("FAIL", "unconfirmed-number", i, f'"{w}"'))
                elif val not in allowed and val not in {"1"}:
                    out.append(Finding("WARN", "word-number", i, f'"{w}": spelled-out number not in confirmed-numbers.md; check it'))


def bullet_groups(lines):
    groups = []
    current_name, current = None, []
    in_experience = False
    section = None
    for i, line in enumerate(lines, 1):
        s = line.strip()
        if s.startswith("## "):
            if current:
                groups.append((current_name, current))
            current = []
            section = s[3:].strip().lower()
            in_experience = section in {"experience", "earlier experience", "projects"}
            current_name = s[3:].strip()
            continue
        if in_experience and s.startswith("**"):
            if current:
                groups.append((current_name, current))
            current = []
            current_name = re.sub(r"\*", "", s)[:70]
            continue
        if s.startswith(("- ", "* ", "• ")):
            current.append((i, len(s[2:].split())))
    if current:
        groups.append((current_name, current))
    return groups


def check_bullet_lengths(lines, out):
    for name, bullets in bullet_groups(lines):
        if len(bullets) < 3:
            continue
        lengths = [n for _, n in bullets]
        if len(set(lengths)) == 1:
            out.append(Finding("FAIL", "bullet-length", bullets[0][0],
                               f'"{name}": all {len(bullets)} bullets are {lengths[0]} words'))
            continue
        run = 1
        for a, b in zip(lengths, lengths[1:]):
            run = run + 1 if a == b else 1
            if run == 3:
                out.append(Finding("WARN", "bullet-length", bullets[0][0],
                                   f'"{name}": 3 bullets in a row are {a} words each {lengths}'))
                break
        # same opening verb on 3+ bullets in a row
        starts = []
    # repeated opening words
    for name, bullets in bullet_groups(lines):
        if len(bullets) < 3:
            continue
        firsts = []
        for i, _ in bullets:
            words = lines[i - 1].strip()[2:].split()
            firsts.append(words[0].lower().strip(",.") if words else "")
        for k in range(len(firsts) - 2):
            if firsts[k] and firsts[k] == firsts[k + 1] == firsts[k + 2]:
                out.append(Finding("WARN", "bullet-structure", bullets[k][0],
                                   f'"{name}": 3 bullets in a row start with "{firsts[k]}"'))
                break


def cover_body(text):
    m = re.search(r"^Dear[^\n]*\n", text, re.M)
    body = text[m.end():] if m else text
    s = re.search(r"^\s*(Sincerely|Regards|Best regards|Thank you|Best)\b", body, re.M)
    if s:
        body = body[:s.start()]
    return body


def check_cover(text, dtype, out):
    if dtype != "cover":
        return None
    body = cover_body(text)
    words = len(body.split())
    if words > 250:
        out.append(Finding("FAIL", "cover-length", 0, f"cover letter body is {words} words (limit about 250)"))
    elif words > 200:
        out.append(Finding("WARN", "cover-length", 0, f"cover letter body is {words} words (Jah asked for concise)"))
    bullets = [l for l in body.splitlines() if l.strip().startswith(("- ", "* ", "• "))]
    if bullets:
        out.append(Finding("WARN", "cover-format", 0,
                           f"cover letter has {len(bullets)} bullet lines; the approved letters use short paragraphs"))
    if re.search(r"\*\*[^*]+:\*\*", body):
        out.append(Finding("WARN", "cover-format", 0, "bold labels in the cover letter read like a template"))
    if re.search(r"here is how my (skills|work) match", body, re.I):
        out.append(Finding("WARN", "cover-format", 0, '"Here is how my skills match" opener was in the drafts Jah called AI'))
    return words


def check_education(lines, out):
    for i, line in enumerate(lines, 1):
        if re.search(r"high school diploma|\bGED\b", line, re.I):
            out.append(Finding("WARN", "education", i,
                               "high school diploma line; Jah's education is MSU Computer Science coursework, 2013-2018"))


def check_cash(lines, out):
    for i, line in enumerate(lines, 1):
        if re.search(r"\b(cash drawers?|house bank|deposits?|cash handling|handled cash|balance[sd]? (the )?cash)\b", line, re.I):
            out.append(Finding("WARN", "unconfirmed-fact", i, "cash or deposit handling is not confirmed (retracted Dec 26, 2026)"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("draft")
    ap.add_argument("--posting")
    ap.add_argument("--numbers", default=os.path.join(HERE, "confirmed-numbers.md"))
    ap.add_argument("--type", choices=["resume", "cover", "auto"], default="auto")
    ap.add_argument("--strict", action="store_true")
    args = ap.parse_args()

    try:
        text = strip_comments(open(args.draft, encoding="utf-8", errors="replace").read())
        if "\ufffd" in text or "\x00" in text:
            print(f"cannot lint {args.draft}: not a UTF-8 Markdown file", file=sys.stderr)
            return 2
    except OSError as e:
        print(f"cannot read draft: {e}", file=sys.stderr)
        return 2
    posting = None
    if args.posting:
        try:
            posting = open(args.posting, encoding="utf-8").read()
        except OSError as e:
            print(f"cannot read posting: {e}", file=sys.stderr)
            return 2
    allowed, never, ask = load_numbers(args.numbers)
    dtype = detect_type(args.draft, text, args.type)
    lines = text.splitlines()

    out = []
    check_banned(lines, out)
    check_name(lines, out)
    check_resulting(lines, out)
    check_tools(lines, posting, out)
    check_labels(lines, out)
    check_placeholders(lines, out)
    check_numbers(lines, allowed, never, out)
    check_cash(lines, out)
    check_education(lines, out)
    if dtype == "resume":
        check_bullet_lengths(lines, out)
    words = check_cover(text, dtype, out)

    dedup, keys = [], set()
    for f in out:
        k = (f.level, f.rule, f.line)
        if f.rule in {"nickname", "resulting-in"} and k in keys:
            continue
        keys.add(k)
        dedup.append(f)
    out = dedup
    fails = [f for f in out if f.level == "FAIL"]
    warns = [f for f in out if f.level == "WARN"]
    status = "FAIL" if fails or (args.strict and warns) else "PASS"

    print(f"{status}: {args.draft} ({dtype})")
    print(f"  posting: {args.posting or 'none given (tool names only warned)'}")
    if words is not None:
        print(f"  cover body words: {words}")
    print(f"  {len(fails)} fail, {len(warns)} warn")
    for f in sorted(out, key=lambda f: (f.level != "FAIL", f.line)):
        where = f"line {f.line}" if f.line else "document"
        print(f"  [{f.level}] {f.rule} ({where}): {f.text}")
    return 0 if status == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
