import { expect, it } from "vitest";
import { hasWordBoundaryMatch } from "./word-match";

it("matches whole words and symbol tokens only", () => {
  expect(hasWordBoundaryMatch("maintenance engineer", "ai")).toBe(false);
  expect(hasWordBoundaryMatch("google cloud engineer", "go")).toBe(false);
  expect(hasWordBoundaryMatch("senior ai engineer", "ai")).toBe(true);
  expect(hasWordBoundaryMatch("c++ developer", "c++")).toBe(true);
});

it("keeps C, C++ and C# apart", () => {
  for (const title of ["C++ Developer", "C# Developer", "Senior C++/C# Engineer", "C++20 Developer"]) {
    expect(hasWordBoundaryMatch(title, "C"), title).toBe(false);
  }
  for (const title of ["C Developer", "C/C++ Developer", "C++/C Developer", "Embedded C"]) {
    expect(hasWordBoundaryMatch(title, "C"), title).toBe(true);
  }
  expect(hasWordBoundaryMatch("C++20 Developer", "C++")).toBe(true);
  expect(hasWordBoundaryMatch("C#/.NET Developer", "c#")).toBe(true);
  expect(hasWordBoundaryMatch("C Developer", "C++")).toBe(false);
  expect(hasWordBoundaryMatch("C++ Developer", "C#")).toBe(false);
});

it("still ends a word at a hyphen, a single plus and other signs", () => {
  expect(hasWordBoundaryMatch("Java-based Developer", "Java")).toBe(true);
  expect(hasWordBoundaryMatch("Go-To-Market Lead", "Go")).toBe(true);
  expect(hasWordBoundaryMatch("Java+React Developer", "Java")).toBe(true);
  expect(hasWordBoundaryMatch("Developer (Java)", "Java")).toBe(true);
});

it("keeps R&D together as one word, and no other use of &", () => {
  for (const title of ["R&D Manager", "Head of R & D", "r&d engineer", "Manager (R&D)"]) {
    expect(hasWordBoundaryMatch(title, "R"), title).toBe(false);
    expect(hasWordBoundaryMatch(title, "D"), title).toBe(false);
  }
  expect(hasWordBoundaryMatch("R&D Manager", "R&D")).toBe(true);
  for (const title of ["R Developer", "R&D Engineer (R, Python)", "R&Python Developer", "R & Data Engineer", "Python&R Developer"]) {
    expect(hasWordBoundaryMatch(title, "R"), title).toBe(true);
  }
  expect(hasWordBoundaryMatch("C&C++ Developer", "C")).toBe(true);
  expect(hasWordBoundaryMatch("Docker & D Developer", "Docker")).toBe(true);
  expect(hasWordBoundaryMatch("Docker & D Developer", "D")).toBe(true);
});

it("counts letters of every alphabet as part of a word", () => {
  expect(hasWordBoundaryMatch("Réceptionniste", "R")).toBe(false);
  expect(hasWordBoundaryMatch("Réceptionniste".normalize("NFD"), "R")).toBe(false);
  expect(hasWordBoundaryMatch("Разработчик", "Раз")).toBe(false);
  expect(hasWordBoundaryMatch("Café", "é")).toBe(false);
  expect(hasWordBoundaryMatch("ÉR Nurse", "R")).toBe(false);
  expect(hasWordBoundaryMatch("Développeur R", "R")).toBe(true);
  expect(hasWordBoundaryMatch("Nestlé Suisse".normalize("NFD"), "nestlé")).toBe(true);
});

it("finds a word next to writing that has no spaces between words", () => {
  expect(hasWordBoundaryMatch("Java开发工程师", "Java")).toBe(true);
  expect(hasWordBoundaryMatch("Javaエンジニア", "Java")).toBe(true);
  expect(hasWordBoundaryMatch("Java개발자", "Java")).toBe(true);
  expect(hasWordBoundaryMatch("高级Java工程师", "Java")).toBe(true);
  expect(hasWordBoundaryMatch("腾讯科技", "腾讯")).toBe(true);
});
