import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EMPTY_ANSWER, QuestionCard } from "./QuestionCard";

const HINT = "This one needs your own words.";
const html = (options: string[], ownWordsHint?: string) =>
  renderToStaticMarkup(
    createElement(QuestionCard, {
      question: { reaction: "", text: "What was hard?", help: "", multiple: false, options },
      answer: EMPTY_ANSWER,
      onChange: () => {},
      onSubmit: () => {},
      ownWordsHint,
    })
  );

describe("a question without options", () => {
  it("says it needs the user's own words", () => {
    expect(html([], HINT)).toContain(HINT);
  });

  it("says nothing when there are options, or where no hint is given", () => {
    expect(html(["The rota", "The phones"], HINT)).not.toContain(HINT);
    expect(html([])).not.toContain("own words.");
  });
});
