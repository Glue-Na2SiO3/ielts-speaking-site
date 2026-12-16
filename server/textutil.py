"""文本工具：富文本转纯文本、英文词数统计（多处共用，避免前后端口径不一致）。"""
from __future__ import annotations

import html as html_lib
import re

TAG_RE = re.compile(r"<[^>]+>")
WORD_RE = re.compile(r"[A-Za-z][A-Za-z'’-]*")
BLOCK_END_RE = re.compile(r"</(?:p|div|li|h[1-6]|tr|blockquote)\s*>|<br\s*/?>", re.I)


def plain_text(raw: str) -> str:
    """把富文本里的 HTML 标签去掉，导出成干净的纯文本（块级标签换行）。"""
    text = BLOCK_END_RE.sub("\n", raw or "")
    text = TAG_RE.sub("", text)
    text = html_lib.unescape(text)
    lines = [ln.strip() for ln in text.splitlines()]
    return "\n".join(ln for ln in lines if ln)


def count_words(raw_or_text: str) -> int:
    """统计英文词数；传富文本或纯文本都可以。"""
    return len(WORD_RE.findall(plain_text(raw_or_text)))
