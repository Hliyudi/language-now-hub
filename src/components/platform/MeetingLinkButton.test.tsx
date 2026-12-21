import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MeetingLinkButton from "./MeetingLinkButton";

describe("saved meeting link", () => {
  it("opens the saved URL in a separate tab and updates after a new link is saved", () => {
    const { rerender } = render(<MeetingLinkButton savedLink="https://zoom.us/j/123" />);
    const link = screen.getByRole("link", { name: /Open link/ });
    expect(link).toHaveAttribute("href", "https://zoom.us/j/123");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    rerender(<MeetingLinkButton savedLink="https://meet.example.com/new-class" />);
    expect(link).toHaveAttribute("href", "https://meet.example.com/new-class");
  });

  it.each([undefined, null, "", "not a link", "javascript:alert(1)"])("does not offer an invalid or missing saved link: %s", savedLink => {
    render(<MeetingLinkButton savedLink={savedLink} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
