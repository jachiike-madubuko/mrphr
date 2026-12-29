#!/usr/bin/env python3
"""Deterministic critic for Jachiike Madubuko's résumé drafts.

Usage:
    python3 critic.py --posting POSTING.txt --master MASTER.md DRAFT.md [--out critic-pass-N.json]

Prints strict JSON. Exit code 0 = approved, 1 = not approved, 2 = input error.
Standard library only; no network or model calls.
"""
import argparse
import json
import os
import re
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lint

# Heuristic limits:
# - Keywords are frequency-ranked 1-3 word phrases, not the output of a part-of-speech
#   tagger. Stopword and verb lists only approximate nouns. Employer names, locations
#   or generic words can still reach the top 5, and a real skill can be missed.
# - The top 5 come from the posting alone, so a skill missing from the draft is not
#   silently dropped. If the posting requires a skill Jah does not have, the critic
#   keeps flagging it; report that gap instead of inventing experience.
# - Keyword matching is case-insensitive and folds simple plurals. It does not match
#   synonyms, abbreviations or other word forms (automate vs. automation).
# - Exactly 4 repetitions is neither missing nor stuffing, per the given thresholds.
# - Metadata, benefits and equal-opportunity text are removed with simple patterns.
# - Acronyms are 2-5 uppercase letters (optional plural "s"). Expansions are checked
#   by initials only. All US state codes are ignored, even when the same letters mean
#   something else (for example ID). Non-initial abbreviations may be flagged.
# - Facts: numbers are checked against the global allowlist, not against the context
#   of each claim. Only tools listed in lint.TOOL_NAMES are checked. Companies and
#   dates are read from Experience; job titles and free-text claims need human review.
#   Equivalent month spellings and dash characters count as the same date.

# - Employer and location words are inferred from the first two posting lines and
#   excluded from keywords; an unusual header can remove a useful word or keep a name.
# - Lint warnings other than missing Experience metrics and "resulting in" (such as
#   spelled-out unknown numbers) do not block approval. Other hard lint failures do.
# - Bullet checks verify the presence of a digit or placeholder, not the full XYZ
#   grammar or the strength of the opening verb. Only "- " bullets under Experience
#   are checked for metrics.
# - Column detection looks for explicit markers such as [column]; inline pipes in
#   job headers are allowed. NEEDS_DATA blocks approval without reducing the score.

EXTRA_BANNED = ["dynamic professional", "proven track record", "cross-functional synergy"]

PENALTIES = {
    "factual_integrity": 20,
    "anti_slop_compliance": 15,
    "keyword_alignment": 10,
    "bullet_structure": 10,
    "ats_format": 25,
}

STATE_CODES = set("""
AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV
NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC
""".split())
COMMON_ACRONYMS = {"US", "USA", "UK", "AM", "PM", "EEO", "OK"}

MONTH = (r"(?:January|February|March|April|May|June|July|August|September|October|November|December|"
         r"Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\.?")
DATE_POINT = rf"(?:{MONTH}\s+(?:19|20)\d{{2}}|\d{{1,2}}/(?:19|20)\d{{2}}|(?:19|20)\d{{2}})"
DATE_END = rf"(?:{DATE_POINT}|Present|Current|Now)"
DATE_RANGE = re.compile(
    rf"(?<!\w){DATE_POINT}\s*(?:-|–|—|−|\bto\b)\s*{DATE_END}(?!\w)", re.I)

MONTH_NUM = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}

NEEDS_DATA = re.compile(r"\[NEEDS_DATA\b[^\]]*\]", re.I)
PLACEHOLDER = re.compile(r"\[(?:NEEDS_DATA|PENDING NUMBER|PENDING|BLANK|TODO|TBD|confirm)\b[^\]]*\]", re.I)

STOPWORDS = set("""
a an the and or but nor so yet as at by for from in into of off on onto out over to up
with within without about above after again against all almost also although always among
any around be been before being below between both can could did do does doing done down
during each either else enough etc even ever every few further had has have having he her
here hers herself him himself his how i if is it its itself just let like may me might
more most much must my myself neither no not now our ours ourselves per same she should
since some such than that the their theirs them themselves then there these they this
those though through throughout thus too under until us very via was we were what when
where whether which while who whom whose why will would you your yours yourself yourselves
other others another own only really quite rather including include includes included
across along beyond based according able ability abilities
experience experiences experienced knowledge skill skills required requirements requirement
qualification qualifications preferred minimum responsibilities responsibility
work working works worked job jobs role roles position positions team teams company
companies employer employee employees candidate candidates people person
year years month months week weeks weekly daily day days time times hour hours
strong excellent good great high highly new well various multiple several
use using used help helps helping ensure ensures ensuring provide provides providing
perform performs performing maintain maintains maintaining make makes making
build builds building built create creates creating develop develops developing
manage manages managing support supports supporting drive driving
need needs needed want wants looking am get gets give take takes taking keep keeping
first second last next one two three four five six seven eight nine ten plus
full full-time part-time temporary seasonal remote hybrid
benefits benefit pay salary compensation insurance
equal opportunity opportunities
engage engaging generate generates generating verify verifies prepare prepares preparing
post posts posting answer answers answering handle handles handling execute executes
follow follows complete completes completing communicate communicates
serve serves serving assist assists assisting explain explaining attempt attempting
close closing check checks checking review reviews reviewing
design designs designing deliver delivers delivering define defines defining
set sets setting track tracks tracking measure measures measuring
connect connects connecting raise raises raising stay stays
evaluate evaluates evaluating simplify simplifies remove removes removing
monitor monitors monitoring partner partners partnering prioritize
document documents documenting map maps mapping decide
own owns owning ship ships shipping
lead leads leading find finds write writes writing run runs running
understand understanding demonstrate demonstrated demonstrating
bring brings bringing adapt adapts
know knows known familiar familiarity proficiency proficient responsible
accurate accurately important additional applicable necessary assigned final timely
courteous motivated outgoing genuine quick quickly safely current clear concise advanced
similar least many less several whole entire show shows shown listed adds add
work works working see look looking become becomes
is are be been being it's we're you'll you're they're that's what's don't
""".split())

GENERIC = set("""
information things thing way ways area areas type types kind kinds
level levels step steps result results impact success environment environments
""".split())


def norm(s):
    s = s.replace("’", "'").replace("‘", "'")
    return re.sub(r"\s+", " ", s).strip().lower()


def singular(w):
    w = w.lower()
    if len(w) <= 3 or not w.isalpha():
        return w
    if w in {"sales", "news", "analytics", "operations", "premises", "series", "tips"}:
        return w
    if w.endswith("ies") and len(w) > 4:
        return w[:-3] + "y"
    if w.endswith(("sses", "ches", "shes", "xes", "zes")):
        return w[:-2]
    if w.endswith(("ss", "us", "is")):
        return w
    if w.endswith("s"):
        return w[:-1]
    return w


def clean_md(s):
    return re.sub(r"[*\x60]+", "", s).strip().strip("_").strip()


def section_name(line):
    m = re.match(r"^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$", line)
    if not m:
        return None
    if len(m.group(1)) <= 2:
        return clean_md(m.group(2)).rstrip(":").lower()
    return None


def is_experience(section):
    if not section:
        return False
    return bool(re.match(r"^(?:(?:professional|work|relevant|earlier|additional)\s+)?experience\b", section)
                or re.match(r"^(?:employment|work history)\b", section))


def normalize_date(s):
    s = norm(s)
    s = re.sub(r"\s*(?:-|–|—|−|\bto\b)\s*", " - ", s)
    s = re.sub(rf"\b({MONTH})\s+((?:19|20)\d{{2}})\b",
               lambda m: f"{MONTH_NUM[m.group(1).lower()[:3]]}/{m.group(2)}", s, flags=re.I)
    s = re.sub(r"\b0?(\d{1,2})/((?:19|20)\d{2})\b",
               lambda m: f"{int(m.group(1))}/{m.group(2)}", s)
    return s


def company_name(field):
    s = clean_md(field)
    s = re.sub(r"\s*\((?:freelance|contract|part[- ]time|full[- ]time|remote|self[- ]employed)\)\s*",
               " ", s, flags=re.I)
    # Standard format: "Company, City, ST". Keep suffixes such as "Acme, Inc".
    parts = [p.strip() for p in s.split(",")]
    name = parts[0]
    if len(parts) > 1 and re.fullmatch(r"(?:inc\.?|llc|ltd\.?|corp\.?|co\.?)", parts[1], re.I):
        name += ", " + parts[1]
    return name.strip()


def parse_job(line):
    """Return the company name if the line is an Experience job header, else None."""
    s = line.strip()
    if not s or re.match(r"^[-*•+]\s+", s):
        return None
    heading = re.match(r"^#{3,6}\s+(.+)$", s)
    bold = s.startswith("**")
    if not (heading or bold):
        if not (DATE_RANGE.search(s) and ("|" in s or " · " in s)):
            return None
    body = heading.group(1) if heading else s
    if "|" in body:
        parts = [p.strip() for p in body.split("|") if p.strip()]
    elif " · " in body:
        parts = [p.strip() for p in body.split(" · ") if p.strip()]
    else:
        parts = [body]

    def is_date_field(p):
        p = clean_md(p)
        return bool(DATE_RANGE.fullmatch(p) or PLACEHOLDER.fullmatch(p))

    if len(parts) >= 3:
        return company_name(parts[1])
    if len(parts) == 2:
        if is_date_field(parts[1]):
            return company_name(parts[0])
        return company_name(parts[1])
    if heading:
        return company_name(body)
    return ""


def experience_lines(lines):
    """Yield (line number, line, company, is_header, bullet number)."""
    section = None
    company = ""
    bullet = 0
    for i, line in enumerate(lines, 1):
        sec = section_name(line)
        if sec is not None:
            section = sec
            company = ""
            bullet = 0
            continue
        if not is_experience(section):
            continue
        job = parse_job(line)
        if job is not None:
            company = job
            bullet = 0
            yield i, line, company, True, 0
        elif re.match(r"^\s*[-*•]\s+", line):
            bullet += 1
            yield i, line, company, False, bullet
        else:
            yield i, line, company, False, 0


def contains_phrase(haystack, phrase):
    phrase = norm(phrase)
    return bool(phrase and re.search(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)", norm(haystack)))


# ---------------------------------------------------------------- keywords

TOKEN = re.compile(r"[A-Za-z][A-Za-z0-9]*(?:[-'][A-Za-z0-9]+)*")

REQ_HEAD = re.compile(
    r"\b(requirements?|qualifications?|what you(?:'ll| will)? need|what we(?:'re| are) looking for|"
    r"must[- ]haves?|required skills|who you are|what you bring|you have|skills required)\b", re.I)
OTHER_HEAD = re.compile(
    r"\b(responsibilities|duties|what you(?:'ll| will) do|a day in the life|about (?:us|the company|the role)|"
    r"job description|nice to haves?|nonessential|benefits|compensation|rewards)\b", re.I)
SKIP_HEAD = re.compile(
    r"^(?:(?:our|total|employee)\s+)*(?:benefits|compensation|rewards|pay|salary|perks|"
    r"equal (?:employment )?opportunity|eeo|total rewards.*|approach to hybrid working)\b", re.I)
METADATA = re.compile(
    r"^(?:-\s*)?(?:indeed\b|linkedin\b|ziprecruiter\b|jobtarget\b|employer careers|"
    r"live status\b|first published\b|posted(?: date)?\b|closing date\b|apply route\b|"
    r"form fields\b|source text\b|text below\b|checked live\b|oracle (?:title|posted|posting|schedule|search)\b|"
    r"town pump requisition\b|pay\s*:|expected hours\s*:|work location\s*:|"
    r"named systems/tools listed\s*:|zone [a-z]\b|\$\d)", re.I)


def posting_segments(posting):
    """Return (line, is_requirement) pairs from the useful part of a posting."""
    result = []
    mode = "normal"
    title_seen = False
    for original in posting.replace("’", "'").splitlines():
        s = original.strip()
        if not s:
            continue
        if not title_seen:
            title_seen = True
            result.append((s, False))
            continue
        if re.match(r"^top \d+ things the employer wants\s*:", s, re.I):
            # Saved packets append the writer's own summary; use the posting itself.
            break
        if re.search(r"https?://", s):
            s = re.sub(r"https?://\S+", " ", s).strip()
            if not s or re.search(r"\b(?:returned|http|greenhouse api|indeed|linkedin|ziprecruiter|jobtarget)\b", s, re.I):
                continue
        if METADATA.search(s):
            continue
        if re.search(r"\brequisition\b", s, re.I) and len(s) < 180:
            continue
        if re.search(r"\b[A-Z]{2}\s+\d{5}\b", s):
            continue

        bulleted = bool(re.match(r"^[-*•]\s+", s))
        plain = re.sub(r"^(?:#{1,6}\s*|[-*•]\s+|\d+[.)]\s+)", "", s)
        plain = clean_md(plain).strip("- ").strip()
        if not plain:
            continue

        if re.search(r"equal (?:employment )?opportunity|reasonable accommodations?|regardless of race|"
                     r"lie detector test", plain, re.I):
            continue
        if re.search(r"\boffers?\b.*\bbenefits\b|\btotal rewards\b|\bbase salary\b|\bstarting salary\b", plain, re.I):
            continue

        short = len(plain.split()) <= 10 and not re.search(r"[.!?]$", plain)
        heading_like = short and (s.startswith("#") or plain.endswith(":") or not bulleted)

        if heading_like:
            if SKIP_HEAD.search(plain):
                mode = "skip"
                continue
            if re.search(r"nice to have|nonessential", plain, re.I):
                mode = "normal"
                continue
            if REQ_HEAD.search(plain):
                mode = "required"
                if ":" not in plain or plain.endswith(":"):
                    continue
            elif OTHER_HEAD.search(plain) or s.startswith("#") or plain.endswith(":"):
                mode = "normal"
                if plain.endswith(":") or s.startswith("#"):
                    continue
            elif mode == "skip" and len(plain.split()) <= 6:
                mode = "normal"

        if mode == "skip":
            continue

        inline_req = bool(re.match(
            r"^(?:minimum |preferred |basic |required )?(?:requirements?|qualifications?|skills)\s*:",
            plain, re.I))
        if inline_req:
            plain = plain.split(":", 1)[1].strip()
        result.append((plain, mode == "required" or inline_req))
    return result


def chunks(text):
    """Split text into runs of content words; punctuation and stopwords end a run."""
    text = text.replace("’", "'")
    out, current = [], []
    last_end = 0
    for m in TOKEN.finditer(text):
        between = text[last_end:m.start()]
        if current and between.strip():
            out.append(current)
            current = []
        last_end = m.end()
        w = m.group(0).lower()
        if w.endswith("'s"):
            w = w[:-2]
        if w in STOPWORDS or len(w) < 2 or "'" in w or re.search(r"\d", w):
            if current:
                out.append(current)
                current = []
            continue
        current.append(singular(w))
    if current:
        out.append(current)
    return out


def employer_words(posting):
    """Infer employer and location words from the saved posting's header lines."""
    lines = [l.strip() for l in posting.splitlines() if l.strip()]
    if not lines:
        return set()
    title = lines[0]
    title_parts = re.split(r"\s+[-–—|]\s+|\s+at\s+", title, maxsplit=1)
    role = {singular(w) for w in TOKEN.findall(title_parts[0])}
    sources = []
    if len(title_parts) > 1:
        sources.append(title_parts[1])
    if len(lines) > 1 and len(lines[1].split()) <= 18 and not re.search(r"[.!?]$", lines[1]):
        second = lines[1]
        if not METADATA.search(second):
            sources.append(re.split(r"\s+·\s+", second)[0])
    words = set()
    for src in sources:
        for w in TOKEN.findall(src):
            k = singular(w)
            if k not in role and k not in STOPWORDS:
                words.add(k)
    return words


def extract_keywords(posting, limit=5):
    segments = posting_segments(posting)
    freq, req, first = Counter(), Counter(), {}
    title = posting.splitlines()[0] if posting.splitlines() else ""
    title_norm = " ".join(singular(w) for w in TOKEN.findall(title))

    excluded = employer_words(posting)
    for text, required in segments:
        for chunk in chunks(text):
            for n in (1, 2, 3):
                for k in range(len(chunk) - n + 1):
                    gram = tuple(chunk[k:k + n])
                    if gram[0] in GENERIC or gram[-1] in GENERIC:
                        continue
                    if any(w in excluded for w in gram):
                        continue
                    freq[gram] += 1
                    if required:
                        req[gram] += 1
                    first.setdefault(gram, len(first))

    scored = []
    for gram, count in freq.items():
        n = len(gram)
        if n > 1 and count < 2 and not req[gram]:
            continue
        score = float(count) + 1.5 * req[gram]
        if n == 2:
            score *= 1.35
        elif n == 3:
            score *= 1.45
        if contains_phrase(title_norm, " ".join(gram)):
            score += 2.0
        scored.append((score, gram))

    scored.sort(key=lambda x: (-x[0], -len(x[1]), first[x[1]]))
    chosen = []
    for _, gram in scored:
        g = list(gram)
        overlap = False
        for c in chosen:
            c = list(c)
            shorter, longer = (g, c) if len(g) <= len(c) else (c, g)
            if any(longer[k:k + len(shorter)] == shorter for k in range(len(longer) - len(shorter) + 1)):
                overlap = True
                break
        if not overlap:
            chosen.append(gram)
        if len(chosen) == limit:
            break
    return [" ".join(g) for g in chosen]


def count_keyword(text, keyword):
    target = keyword.split()
    words = []
    for m in re.finditer(r"[A-Za-z][A-Za-z0-9]*(?:[-'][A-Za-z0-9]+)*|[^\w\s]", text.replace("’", "'")):
        w = m.group(0).lower()
        if w.endswith("'s"):
            w = w[:-2]
        if len(target) == 1 and "-" in w and singular(w) != target[0]:
            parts = w.split("-")
            if target[0] in [singular(part) for part in parts]:
                words.append(target[0])
                continue
        words.append(singular(w))
    n = len(target)
    count, k = 0, 0
    while k <= len(words) - n:
        if words[k:k + n] == target:
            count += 1
            k += n
        else:
            k += 1
    return count


# ---------------------------------------------------------------- acronyms

ACRONYM = re.compile(r"(?<![A-Za-z0-9_&])([A-Z]{2,5})(s?)(?![A-Za-z0-9_&])")
CONNECTORS = {"of", "and", "the", "for", "to", "in", "on", "a", "an", "&", "as", "at"}


def expansion_before(text, start, end, acronym):
    """True when the acronym is the parenthesized part of 'Long Form (ABC)'."""
    before, after = text[:start], text[end:]
    if not before.endswith("(") or not after.startswith(")"):
        return False
    prefix = before[:-1].rstrip().rstrip("*_\x60")
    prefix = re.split(r"[\n.!?;:|]", prefix)[-1]
    words = re.findall(r"[A-Za-z]+|&", prefix)[-(len(acronym) + 4):]

    def match(idx, j, begin):
        if idx == len(words):
            return j == len(acronym)
        w = words[idx].lower()
        if j < len(acronym) and w[0] == acronym[j].lower() and match(idx + 1, j + 1, begin):
            return True
        if idx > begin and w in CONNECTORS:
            return match(idx + 1, j, begin)
        return False

    return any(words[b].lower() not in CONNECTORS and match(b, 0, b) for b in range(len(words)))


def posting_expands_pos(posting):
    return bool(re.search(r"\bpoint[\s-]+of[\s-]+sale\b", posting, re.I))


def mask(s):
    return re.sub(r"[^\n]", " ", s)


# ---------------------------------------------------------------- audit

class Audit:
    def __init__(self):
        self.scores = {k: 100 for k in PENALTIES}
        self.feedback = []

    def add(self, category, prefix, message, penalize=True):
        item = f"{prefix}: {message}"
        if item in self.feedback:
            return
        self.feedback.append(item)
        if penalize:
            self.scores[category] = max(0, self.scores[category] - PENALTIES[category])

    def result(self):
        return {
            "approved": not self.feedback,
            "scores": self.scores,
            "actionable_feedback": self.feedback,
        }


def word_pattern(w):
    return r"(?<![\w-])" + re.escape(w) + r"(?![\w-])"


def tool_pattern(t):
    return r"(?<![\w.])" + re.escape(t) + r"(?!\w)"


def audit(draft, posting, master, allowed, never):
    a = Audit()
    text = lint.strip_comments(draft)
    master_text = lint.strip_comments(master)
    lines = text.splitlines()

    # 1. Factual integrity
    numbers = []
    lint.check_numbers(lines, allowed, never, numbers)
    for f in numbers:
        if f.level == "FAIL":
            a.add("factual_integrity", "HALLUCINATION", f"Line {f.line}: number {f.text}.")

    master_jobs = {}
    current = None
    for _, line, company, header, _ in experience_lines(master_text.splitlines()):
        if header:
            current = norm(company)
            master_jobs.setdefault(current, set())
        for d in DATE_RANGE.finditer(line):
            if current is not None:
                master_jobs[current].add(normalize_date(d.group(0)))
    master_dates = {normalize_date(d.group(0)) for d in DATE_RANGE.finditer(master_text)}

    draft_exp = list(experience_lines(lines))
    for i, line, company, header, _ in draft_exp:
        if header:
            if not company:
                a.add("factual_integrity", "HALLUCINATION",
                      f"Line {i}: could not read the company name in Experience; use **Title** | Company | dates.")
            elif PLACEHOLDER.search(company):
                pass
            elif norm(company) not in master_jobs:
                if master_jobs or not contains_phrase(master_text, company):
                    a.add("factual_integrity", "HALLUCINATION",
                          f"Line {i}: company \"{company}\" is not an employer in the master résumé.")
        for d in DATE_RANGE.finditer(line):
            value = normalize_date(d.group(0))
            known = norm(company) in master_jobs
            ok = value in master_jobs[norm(company)] if known else value in master_dates
            if not ok:
                where = f" for {company}" if company else ""
                a.add("factual_integrity", "HALLUCINATION",
                      f"Line {i}: date range \"{d.group(0)}\"{where} does not match the master résumé.")

    tools = []
    lint.check_tools(lines, posting, tools)
    for f in tools:
        a.add("factual_integrity", "HALLUCINATION", f"Line {f.line}: tool {f.text}.")

    # The critic prompt also requires every named tool to exist in the master résumé.
    for i, line in enumerate(lines, 1):
        for tool in lint.TOOL_NAMES:
            if tool in lint.TOOL_SKIP or not re.search(tool_pattern(tool), line, re.I):
                continue
            if any(t != tool and tool.lower() in t.lower() and re.search(re.escape(t), line, re.I)
                   for t in lint.TOOL_NAMES):
                continue
            if not re.search(tool_pattern(tool), master_text, re.I):
                a.add("factual_integrity", "HALLUCINATION",
                      f"Line {i}: tool \"{tool}\" does not exist in the master résumé.")

    # 2. Banned slop and nickname
    banned = []
    lint.check_banned(lines, banned)
    by_line = {}
    for f in banned:
        if f.level == "FAIL":
            by_line.setdefault(f.line, []).append(f.text.strip('"'))
    for i, line in enumerate(lines, 1):
        low = line.lower()
        found = list(by_line.get(i, []))
        for w in EXTRA_BANNED:
            if re.search(word_pattern(w), low) and w not in found:
                found.append(w)
        for w in found:
            longer = [o for o in found if o != w and re.search(word_pattern(w), o)]
            if longer:
                remainder = low
                for o in longer:
                    remainder = remainder.replace(o, " ")
                if not re.search(word_pattern(w), remainder):
                    continue
            a.add("anti_slop_compliance", "BANNED WORD",
                  f"Line {i}: \"{w}\". Replace with plain wording.")

    names = []
    lint.check_name(lines, names)
    for f in names:
        a.add("ats_format", "FORMAT", f"Line {f.line}: {f.text}.")

    # 3. Keywords and acronyms
    keywords = extract_keywords(posting)
    if not keywords:
        a.add("keyword_alignment", "KEYWORD", "No candidate keywords could be extracted from the posting.")
    keyword_text = PLACEHOLDER.sub(" ", text)
    for kw in keywords:
        count = count_keyword(keyword_text, kw)
        if count < 2:
            a.add("keyword_alignment", "KEYWORD",
                  f"Missing \"{kw}\": appears {count} time(s); use it 2-3 times across Summary, Experience and Skills if the master supports it.")
        elif count > 4:
            a.add("keyword_alignment", "KEYWORD",
                  f"Stuffing \"{kw}\": appears {count} times; reduce to 2-3.")

    acr_text = re.sub(r"https?://\S+|\S+@\S+\.\S+", lambda m: mask(m.group(0)), text)
    acr_text = PLACEHOLDER.sub(lambda m: mask(m.group(0)), acr_text)
    acr_lines = acr_text.split("\n")
    standard_heads = {
        "SUMMARY", "PROFILE", "SKILLS", "CORE SKILLS", "TECHNICAL SKILLS", "EXPERIENCE",
        "WORK EXPERIENCE", "PROFESSIONAL EXPERIENCE", "EARLIER EXPERIENCE", "EDUCATION",
        "PROJECTS", "TRAINING", "CERTIFICATIONS", "AWARDS", "SYSTEMS",
    }
    for k, line in enumerate(acr_lines):
        m = re.match(r"^\s*#{1,6}\s+(.+?)\s*$", line)
        if m and m.group(1).rstrip(":") in standard_heads:
            acr_lines[k] = mask(line)
    acr_text = "\n".join(acr_lines)

    seen = set()
    for m in ACRONYM.finditer(acr_text):
        acr = m.group(1)
        if acr in seen:
            continue
        seen.add(acr)
        if acr in STATE_CODES or acr in COMMON_ACRONYMS:
            continue
        if acr == "POS" and not posting_expands_pos(posting):
            continue
        if not expansion_before(acr_text, m.start(), m.end(), acr):
            line_no = acr_text.count("\n", 0, m.start()) + 1
            a.add("keyword_alignment", "ACRONYM",
                  f"Line {line_no}: \"{acr}\" is not spelled out on first use; write Long Form ({acr}).")

    # 4. Bullets
    structure = []
    lint.check_resulting(lines, structure)
    xyz_lines = {f.line for f in structure if f.rule == "xyz-metric"}
    exp_bullets = {i: (company, n) for i, line, company, header, n in draft_exp
                   if not header and re.match(r"^\s*-\s+", line)}

    for i, line in enumerate(lines, 1):
        if i in exp_bullets:
            company, n = exp_bullets[i]
            where = f"Bullet {n} under {company or 'Experience'}"
            needs = NEEDS_DATA.findall(line)
            body = line.strip()[2:]
            if needs:
                for marker in needs:
                    a.add("bullet_structure", "NEEDS_DATA",
                          f"{where} (line {i}) has {marker}; ask Jah to fill it.", penalize=False)
            elif i in xyz_lines or not re.search(r"\d", body):
                a.add("bullet_structure", "MISSING METRIC",
                      f"{where} (line {i}) has no number; add a confirmed metric or [NEEDS_DATA: what metric?].")
        else:
            for marker in NEEDS_DATA.findall(line):
                a.add("bullet_structure", "NEEDS_DATA",
                      f"Line {i} has {marker}; ask Jah to fill it.", penalize=False)

        for marker in PLACEHOLDER.findall(line):
            if not NEEDS_DATA.fullmatch(marker):
                a.add("bullet_structure", "NEEDS_DATA",
                      f"Line {i} has unfilled marker {marker}; resolve it before approval.", penalize=False)

    for f in structure:
        if f.rule == "resulting-in":
            a.add("bullet_structure", "BULLET", f"Line {f.line}: {f.text}.")

    # Other hard failures from lint should not pass the draft gate.
    other = []
    lint.check_labels(lines, other)
    lint.check_bullet_lengths(lines, other)
    for f in other:
        if f.level == "FAIL":
            if f.rule == "posting-label":
                a.add("ats_format", "FORMAT", f"Line {f.line}: {f.text}.")
            else:
                a.add("bullet_structure", "BULLET", f"Line {f.line}: {f.text}.")

    if not text.strip():
        a.add("ats_format", "FORMAT", "Draft is empty.")
    elif not any(is_experience(section_name(l)) for l in lines):
        a.add("ats_format", "FORMAT", "No Experience section found; use a ## Experience heading.")

    # 5. ATS format. Inline pipes in job headers are separators, not tables.
    column_marker = re.compile(
        r"(?:\[\s*/?\s*(?:columns?|col|column[ -]break|next[ -]column)\s*\]|"
        r"<!--\s*/?\s*(?:columns?|col|column[ -]break|next[ -]column)\b.*?-->|"
        r"^\s*:::+.*$|"
        r"\\begin\{(?:multicols|tabular|minipage)\}|"
        r"\b(?:column-count|columns)\s*:\s*\d+|"
        r"\|\|\|)", re.I)
    columns = []
    draft_lines = draft.splitlines()
    for i, line in enumerate(draft_lines, 1):
        s = line.strip()
        if re.search(r"\|\s*:?-{2,}:?\s*(?:\||$)", s) or re.search(r"^\s*:?-{2,}:?\s*\|", s):
            a.add("ats_format", "FORMAT", f"Line {i}: Markdown table; use a single-column list.")
        elif s.startswith("|") and s.endswith("|") and s.count("|") >= 2:
            a.add("ats_format", "FORMAT", f"Line {i}: Markdown table row; use a single-column list.")
        if re.search(r"!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])", line) or re.match(r"^\s*!\[[^\]]*\]\s*$", line):
            a.add("ats_format", "FORMAT", f"Line {i}: image; remove graphics.")
        for _ in column_marker.finditer(line):
            columns.append(i)

    html = re.compile(r"<!--.*?-->|</?[A-Za-z][A-Za-z0-9-]*(?:\s+[^<>]*?)?\s*/?>", re.S)
    for m in html.finditer(draft):
        line_no = draft.count("\n", 0, m.start()) + 1
        a.add("ats_format", "FORMAT", f"Line {line_no}: HTML {m.group(0)[:60]!r}; use plain Markdown.")

    if len(columns) > 1:
        where = ", ".join(str(i) for i in sorted(set(columns)))
        a.add("ats_format", "FORMAT", f"Multiple column markers on lines {where}; use one column.")
    elif len(columns) == 1:
        line = draft_lines[columns[0] - 1]
        if re.search(r"columns|multicols|tabular|column-count", line, re.I):
            a.add("ats_format", "FORMAT",
                  f"Line {columns[0]}: multi-column layout marker; use one column.")

    return a.result()


def read_file(path):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    if "\x00" in text:
        raise ValueError(f"{path}: not a text file")
    return text


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("draft")
    ap.add_argument("--posting", required=True)
    ap.add_argument("--master", required=True)
    ap.add_argument("--out", help="also write the JSON result to this file")
    args = ap.parse_args(argv)

    numbers_path = os.path.join(HERE, "confirmed-numbers.md")
    try:
        draft = read_file(args.draft)
        posting = read_file(args.posting)
        master = read_file(args.master)
        allowed, never, _ = lint.load_numbers(numbers_path)
        if args.out:
            target = os.path.realpath(args.out)
            protected = [args.draft, args.posting, args.master, numbers_path,
                         os.path.abspath(__file__), os.path.join(HERE, "lint.py")]
            if target in {os.path.realpath(p) for p in protected}:
                raise ValueError("--out would overwrite an input or script file")
        result = audit(draft, posting, master, allowed, never)
        output = json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        if args.out:
            with open(args.out, "w", encoding="utf-8") as f:
                f.write(output)
    except (OSError, UnicodeError, ValueError) as e:
        print(f"critic.py: {e}", file=sys.stderr)
        return 2

    sys.stdout.write(output)
    return 0 if result["approved"] else 1


if __name__ == "__main__":
    sys.exit(main())
