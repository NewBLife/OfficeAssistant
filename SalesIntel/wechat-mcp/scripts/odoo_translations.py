"""Run inside Odoo shell with POST_ID and TRANSLATIONS_JSON set."""
import json
from html.parser import HTMLParser
import os
from pathlib import Path

class VisibleText(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.parts = []
        self.feed(str(html))
        self.close()

    def handle_data(self, data):
        self.parts.append(data)


def visible(html):
    return " ".join("".join(VisibleText(html).parts).split())


mode = os.environ.get("BAMBOOFLOW_PUBLISH_MODE", "draft")
if mode not in ("draft", "direct"):
    raise ValueError("Unknown publish mode")
bundle = json.loads(Path(os.environ["TRANSLATIONS_JSON"]).read_text(encoding="utf-8"))
versions = bundle["versions"]
if bundle["errors"] or set(versions) != {"en_US", "zh_CN", "ja_JP"}:
    raise ValueError("Invalid language bundle")
post = env["blog.post"].browse(int(os.environ["POST_ID"])).exists()
post.ensure_one()
post = post.with_context(lang="en_US")
if post.is_published or post.blog_id.id != 2 or post.name != versions["en_US"]["name"]:
    raise ValueError("Expected matching unpublished Technology draft")
site = env["website"].search([])
site.ensure_one()
if site.name != "BambooflowTech" or not set(versions).issubset(site.language_ids.mapped("code")):
    raise ValueError("Unexpected website or languages")
for code in ("zh_CN", "ja_JP"):
    localized = post.with_context(lang=code)
    values = versions[code]
    if set(values) != {"name", "content"} or not all(isinstance(v, str) and v.strip() for v in values.values()):
        raise ValueError("Invalid translated fields")
    if localized.name not in (post.name, values["name"]) or localized.content not in (post.content, values["content"]):
        raise ValueError("Review existing translation before replacing it")
    localized.write(values)
for code, values in versions.items():
    localized = post.with_context(lang=code)
    if localized.name != values["name"] or not localized.content or localized.is_published:
        raise ValueError("Translation verification failed")
    if not visible(values["content"]) or visible(localized.content) != visible(values["content"]):
        raise ValueError("Body mismatch: " + code)
if mode == "direct":
    if bundle["warnings"] or len({visible(v["content"]) for v in versions.values()}) != 3:
        raise ValueError("Review warnings or duplicate translations before publishing")
    post.write({"is_published": True})
    if not post.is_published:
        raise ValueError("Publish verification failed")
env.cr.commit()
print("Published" if post.is_published else "Draft", post.id)
