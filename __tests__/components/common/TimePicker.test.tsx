import { act, render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { saveLanguagePreference } from "@/i18n/languagePreference";
import { loadLocaleMessages, t } from "@/i18n/messages";
import React, { useState } from "react";
import TimePicker from "@/components/common/TimePicker";

// Create Wave keeps a date and passes the picked hours and minutes to
// setHours, which rolls values past 23 or 59 into the next days.
function DatedTimePicker({
  hours,
  minutes,
  minTime,
}: {
  readonly hours: number;
  readonly minutes: number;
  readonly minTime?: { hours: number; minutes: number };
}) {
  const [date, setDate] = useState(new Date(2027, 0, 15, hours, minutes));
  return (
    <>
      <TimePicker
        hours={date.getHours()}
        minutes={date.getMinutes()}
        minTime={minTime}
        onTimeChange={(nextHours, nextMinutes) => {
          const next = new Date(date);
          next.setHours(nextHours, nextMinutes, 0, 0);
          setDate(next);
        }}
      />
      <output>
        {`day ${date.getDate()}, ${date.getHours()}:${date.getMinutes()}`}
      </output>
    </>
  );
}

describe("TimePicker", () => {
  it("labels hour and minute inputs for accessibility", () => {
    const onChange = jest.fn();
    render(<TimePicker hours={9} minutes={15} onTimeChange={onChange} />);

    const hoursInput = screen.getByLabelText("Hours");
    const minutesInput = screen.getByLabelText("Minutes");

    fireEvent.change(hoursInput, { target: { value: "10" } });
    expect(onChange).toHaveBeenCalledWith(10, 15);

    fireEvent.change(minutesInput, { target: { value: "45" } });
    expect(onChange).toHaveBeenCalledWith(9, 45);
  });

  it("localizes periods and presets without shifting the selected wall time", async () => {
    await loadLocaleMessages("ja-JP");
    const onChange = jest.fn();
    render(
      <TimePicker
        hours={9}
        minutes={30}
        onTimeChange={onChange}
        minTime={{ hours: 9, minutes: 30 }}
      />
    );
    try {
      act(() => saveLanguagePreference("ja-JP"));
      expect(screen.getByText("午前")).toBeInTheDocument();
      const period = screen.getByRole("button", { name: /^午前 · / });
      expect(period).toHaveAccessibleDescription("午前");
      expect(period).toHaveAttribute("type", "button");
      expect(screen.getByText("午前9時")).toBeDisabled();
      const description = t("ja-JP", "interface.timePickerEarliest", {
        time: "午前9:30",
      });
      expect(screen.getByText(description)).toBeInTheDocument();
      fireEvent.click(screen.getByText("午後11:59"));
      expect(onChange).toHaveBeenCalledWith(23, 59);
    } finally {
      act(() => saveLanguagePreference(null));
    }
  });

  it("toggles am/pm respecting minTime", () => {
    const onChange = jest.fn();
    render(
      <TimePicker
        hours={9}
        minutes={0}
        onTimeChange={onChange}
        minTime={{ hours: 8, minutes: 0 }}
      />
    );
    expect(screen.getByRole("button", { pressed: true })).toHaveTextContent(
      "9 AM"
    );
    fireEvent.click(screen.getByRole("button", { name: "Toggle AM/PM" }));
    expect(onChange).toHaveBeenCalledWith(21, 0);
  });

  it("describes minimum time and disables earlier quick options", () => {
    const onChange = jest.fn();
    render(
      <TimePicker
        hours={9}
        minutes={0}
        onTimeChange={onChange}
        minTime={{ hours: 9, minutes: 30 }}
      />
    );

    const hoursInput = screen.getByLabelText("Hours");
    const minutesInput = screen.getByLabelText("Minutes");

    const describedBy = hoursInput.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();

    const description = document.getElementById(describedBy ?? "");
    expect(description).not.toBeNull();
    expect(description).toHaveTextContent(
      "Earliest selectable time is 9:30 AM."
    );

    expect(minutesInput.getAttribute("aria-describedby")).toBe(describedBy);

    const early = screen.getByText("9 AM") as HTMLButtonElement;
    const later = screen.getByText("12 PM");
    expect(early).toBeDisabled();
    fireEvent.click(later);
    expect(onChange).toHaveBeenCalledWith(12, 0);
  });

  it.each([
    {
      entry: "8 in an emptied hour field",
      start: { hours: 23, minutes: 59 },
      field: "Hours",
      keys: "{Backspace}{Backspace}8",
      expected: "day 15, 20:59",
    },
    {
      entry: "an hour that starts before the earliest time",
      start: { hours: 10, minutes: 0, minTime: { hours: 9, minutes: 30 } },
      field: "Hours",
      keys: "{Backspace}{Backspace}11",
      expected: "day 15, 11:0",
    },
    {
      entry: "an hour above 12",
      start: { hours: 18, minutes: 0 },
      field: "Hours",
      keys: "8",
      expected: "day 15, 18:0",
    },
    {
      entry: "minutes above 59",
      start: { hours: 23, minutes: 59 },
      field: "Minutes",
      keys: "30",
      expected: "day 15, 23:59",
    },
  ])("keeps the day after $entry", async ({ start, field, keys, expected }) => {
    const user = userEvent.setup();
    render(<DatedTimePicker {...start} />);

    await user.click(screen.getByLabelText(field));
    await user.keyboard(keys);

    expect(screen.getByRole("status")).toHaveTextContent(expected);
  });

  it("shows the chosen time again after an entry it cannot use", async () => {
    const user = userEvent.setup();
    render(<DatedTimePicker hours={18} minutes={0} />);
    const hoursInput = screen.getByLabelText("Hours");

    await user.click(hoursInput);
    await user.keyboard("8");
    expect(hoursInput).toHaveValue(68);
    await user.tab();
    expect(hoursInput).toHaveValue(6);

    await user.click(hoursInput);
    await user.keyboard("8");
    // Assistive technology can press a button without moving focus.
    fireEvent.click(screen.getByRole("button", { name: "9 AM" }));
    expect(hoursInput).toHaveValue(9);
  });
});
