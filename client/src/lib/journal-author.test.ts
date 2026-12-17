import { describe, expect, it } from "vitest";
import { AUTHOR_BIO_MIN, authorNameError, sameAsError, sameAsLabel, sameAsOk } from "./journal-author";

describe("sameAs whitelist", () => {
  it("accepts https links to whitelisted social hosts, subdomains included", () => {
    expect(sameAsOk("https://t.me/ichibaby")).toBe(true);
    expect(sameAsOk("https://www.instagram.com/ichiba.by/")).toBe(true);
    expect(sameAsOk("https://vk.com/club1")).toBe(true);
    expect(sameAsOk("https://music.youtube.com/channel/x")).toBe(true);
  });

  it("rejects other hosts, plain http and not-a-url", () => {
    expect(sameAsOk("https://example.com/me")).toBe(false);
    expect(sameAsOk("http://t.me/ichibaby")).toBe(false);
    expect(sameAsOk("t.me/ichibaby")).toBe(false);
    expect(sameAsOk("не ссылка")).toBe(false);
    expect(sameAsOk("")).toBe(false);
  });

  it("an evil lookalike host is not the whitelist host", () => {
    expect(sameAsOk("https://t.me.evil.example/ichiba")).toBe(false);
    expect(sameAsOk("https://notinstagram.com/me")).toBe(false);
  });

  it("the form's error line names the reason", () => {
    expect(sameAsError("")).toMatch(/пуст/i);
    expect(sameAsError("t.me/x")).toMatch(/https/);
    expect(sameAsError("https://example.com")).toMatch(/нельзя/);
    expect(sameAsError("https://t.me/x")).toBe("");
  });
});

describe("labels and limits", () => {
  it("the label is the host without www", () => {
    expect(sameAsLabel("https://www.instagram.com/ichiba.by/")).toBe("instagram.com");
    expect(sameAsLabel("https://t.me/ichibaby")).toBe("t.me");
  });

  it("the bio gate is 50 characters — the server checks the same", () => {
    expect(AUTHOR_BIO_MIN).toBe(50);
  });
});

describe("authorName", () => {
  it("accepts a plain name and collapses inner whitespace", () => {
    expect(authorNameError("Анна   Соколова")).toBe("");
    expect(authorNameError("MIRAR")).toBe("");
  });

  it("rejects the fake-identity marks", () => {
    expect(authorNameError("A")).toMatch(/от 2 символов/);
    expect(authorNameError("admin")).toMatch(/нельзя/);
    expect(authorNameError("Админ")).toMatch(/нельзя/);
    expect(authorNameError("me@example.com")).toMatch(/email/);
  });
});
