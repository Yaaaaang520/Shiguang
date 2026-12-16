"use strict";

/*
 * Week parsing and day-column fitting adapted from CQY007CQ/super-schedule
 * https://github.com/CQY007CQ/super-schedule/blob/56a30d4edba228a3db029d9ce662dcadcf4a7637/src/app.js
 * MIT License
 *
 * Copyright (c) 2026 陈乾源
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const courseReader = (() => {
  function weekRanges(value, fallback, repeat = "") {
    const text = String(value).replace(/第|周次|星期|周|[（）()\s]/g, "")
      .replace(/[，、;；]/g, ",").replace(/[~～—－–至到]/g, "-");
    if (!text || /^(每|单|双|全)$/.test(text)) {
      return [{ from: 1, to: fallback, repeat: parity(text + repeat) }];
    }
    return text.split(",").filter(Boolean).map(part => {
      const match = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part.replace(/[单双]/g, ""));
      if (!match) return { from: 0, to: 0, repeat: "all" };
      return { from: Number(match[1]), to: Number(match[2] || match[1]), repeat: parity(part + repeat) };
    });
  }

  function parity(part) {
    if (/单双/.test(part)) return "all";
    if (/单|odd/i.test(part)) return "odd";
    return /双|even/i.test(part) ? "even" : "all";
  }

  // Fit a weekday grid to the visible headers, allowing omitted weekend columns.
  function fitDaySlots(headers) {
    const sorted = [...headers].sort((a, b) => a.day - b.day);
    const first = sorted[0], last = sorted.at(-1);
    if (!first || last.day === first.day) return null;
    const width = (last.x - first.x) / (last.day - first.day);
    if (width <= 1) return null;
    const left = sorted.reduce((sum, h) => sum + h.x - (h.day - 0.5) * width, 0) / sorted.length;
    return { left, width, bottom: Math.max(...headers.map(item => item.y)) };
  }

  const mark = /[（(]?\s*第?(\d{1,2})(?:\s*[-~～—–至]\s*(\d{1,2}))?\s*节\s*[)）]?/g;
  const weeksAtStart = /^(?:第?\d{1,2}(?:[-~～—–至]\d{1,2})?周?(?:[（(]?[单双]周?[)）]?)?[,，、;；]?)+/;
  function denseCell(text, day, weeks) {
    const results = [];
    const sections = [...text.matchAll(mark)];
    let name = "";
    for (const [i, section] of sections.entries()) {
      // A second period marker can introduce a variant of the preceding course.
      const before = text.slice(i ? sections[i - 1].index : 0, section.index).trim();
      const candidate = i ? before.split(/学分\s*[:：]\s*\d+(?:\.\d+)?/).at(-1).trim() : before;
      if (candidate && !candidate.includes("/") && !candidate.includes("节")) {
        name = candidate.replace(/\s*\n\s*/g, "").trim();
      }
      const body = text.slice(section.index + section[0].length, sections[i + 1]?.index).replace(/\s+/g, "");
      const weekText = body.match(weeksAtStart)?.[0];
      if (!name || !weekText || !weekText.includes("周")) continue;
      const room = /(?:场地|地点|教室)[:：]([^/;；]*)/.exec(body)?.[1] ?? "";
      const teacher = /(?:教师|老师)[:：]([^/;；]*)/.exec(body)?.[1] ?? "";
      for (const span of weekRanges(weekText, weeks)) {
        results.push({ name, day, room, teacher, first: +section[1], last: +(section[2] || section[1]), ...span });
      }
    }
    return results;
  }

  function parsePdfPages(pages, weeks) {
    const columns = Array.from({ length: 7 }, () => []);
    const notes = [];
    const courses = [];
    let grid;
    let title = "";
    let missed = 0;
    for (const items of pages) {
      const headers = items.filter(item => /^(?:星期|周|礼拜)[一二三四五六日天1-7]$/.test(item.text))
        .map(item => ({ ...item, day: importDay(item.text), x: item.x + item.width / 2 }));
      const next = fitDaySlots(headers);
      if (next) grid = next;
      if (!grid) { missed++; continue; }
      for (const item of items.sort((a, b) => a.y - b.y || a.x - b.x)) {
        if (/^\d{4}[-—]\d{4}学年.*学期$/.test(item.text)) title ||= item.text;
        if (/^(?:实践课程|其他课程|集中实践)[:：]/.test(item.text)) {
          notes.push(item.text);
          continue;
        }
        if (next && item.y <= grid.bottom + 1) continue;
        const column = Math.floor((item.x + Math.min(item.width / 2, grid.width * 0.4) - grid.left) / grid.width);
        if (column < 0 || column > 6 || /^(?:打印时间|打印日期|第\d+页)/.test(item.text)) continue;
        columns[column].push(item.text);
      }
    }
    for (const [index, lines] of columns.entries()) {
      const text = lines.join("\n");
      const parsed = denseCell(text, index + 1, weeks);
      if (!parsed.length && text.trim()) missed++;
      courses.push(...parsed);
    }
    return { courses, notes, title, missed };
  }

  async function readPdf(file, weeks, signal) {
    const task = await loadPdf(file);
    const pages = [];
    try {
      const pdf = await task.promise;
      for (let i = 1; i <= pdf.numPages; i++) {
        signal.throwIfAborted();
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent({ disableNormalization: true });
        const items = [];
        for (const item of content.items) {
          if (!item.str?.trim()) continue;
          const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
          items.push({ x, y, text: item.str.trim(), width: item.width });
        }
        pages.push(items);
        page.cleanup();
      }
      return parsePdfPages(pages, weeks);
    } finally {
      await task.destroy();
    }
  }

  // Suppress an unassigned slot only if a named room covers the same class and every one of its periods.
  function consolidate(courses, existing) {
    const keys = new Set();
    const unique = [];
    const notes = new Set();
    for (const course of [...existing, ...courses]) {
      const { name, day, first, last, from, to, repeat, room, teacher } = course;
      const key = JSON.stringify([name, day, first, last, from, to, repeat, room || "", teacher || ""]);
      if (keys.has(key)) continue;
      keys.add(key);
      unique.push(course);
    }
    const result = unique.slice(existing.length).filter(item => {
      if (!/^(未排地点|未安排|待定)$/.test(item.room)) return true;
      const actual = unique.find(other => other.name === item.name && other.day === item.day &&
        other.teacher === item.teacher && other.from === item.from && other.to === item.to &&
        other.repeat === item.repeat && other.first <= item.first && other.last >= item.last &&
        other.room && !/^(未排地点|未安排|待定)$/.test(other.room));
      if (!actual) return true;
      notes.add(item.name + " 周" + "一二三四五六日"[item.day - 1] + " 第" + item.from +
        (item.from === item.to ? "" : "–" + item.to) + "周，同一时段的「" + item.room + "」已并入" + actual.room +
        "（第" + actual.first + "–" + actual.last + "节）。");
      return false;
    });
    return { result, notes: [...notes] };
  }

  return { weekRanges, denseCell, readPdf, consolidate };
})();
