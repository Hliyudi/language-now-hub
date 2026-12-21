import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SlotTypePicker from "./SlotTypePicker";

describe("slot type selection", () => {
  it("does not mutate on open and disables in-person classes outside opening hours", () => {
    const onChoose = vi.fn();
    render(<SlotTypePicker title="Choose type" description="Monday 6:00" hour={0} onChoose={onChoose} onClose={vi.fn()} />);
    expect(onChoose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "In-Person" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Virtual" })).toBeEnabled();
  });

  it("saves exactly the chosen type before closing", async () => {
    const onChoose = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<SlotTypePicker title="Choose type" description="Monday 9:00" hour={3} onChoose={onChoose} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "In-Person" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("in-person");
  });

  it("shows a rejected save and allows retry without closing", async () => {
    const onChoose = vi.fn().mockRejectedValueOnce(new Error("Leave one hour for travel")).mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    render(<SlotTypePicker title="Choose type" description="Monday 9:00" hour={3} onChoose={onChoose} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Virtual" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Leave one hour for travel");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Virtual" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("prevents changing type or deleting again while a save is pending", async () => {
    let finish!: () => void;
    const onChoose = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const onClose = vi.fn();
    render(<SlotTypePicker title="Choose type" description="Monday 9:00" hour={3} allowRemove onChoose={onChoose} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove from recurring pattern" }));
    fireEvent.click(screen.getByRole("button", { name: "Virtual" }));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("remove");
    expect(onClose).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});


it("admin unrestricted picker allows in-person outside school hours", async () => {
  const onChoose = vi.fn().mockResolvedValue(undefined);
  render(<SlotTypePicker title="Choose type" description="Monday 23:00" hour={17} unrestricted onChoose={onChoose} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "In-Person" }));
  await waitFor(() => expect(onChoose).toHaveBeenCalledWith("in-person"));
  expect(screen.queryByText(/Leave one free hour/)).not.toBeInTheDocument();
});
