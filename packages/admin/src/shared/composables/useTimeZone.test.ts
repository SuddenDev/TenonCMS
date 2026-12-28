import { afterEach, expect, it } from "vitest";
import { formatDate } from "@/shared/utils";
import { useTimeZone } from "./useTimeZone";

const { preferred, timeZone } = useTimeZone();
afterEach(() => (preferred.value = null));

it("formats the day an instant has in the user's time zone", () => {
  const at = "2027-01-05T00:30:00.000Z";
  preferred.value = "UTC";
  expect(formatDate(at, "en", timeZone.value)).toBe("Jan 5, 2027");
  preferred.value = "America/New_York";
  expect(formatDate(at, "en", timeZone.value)).toBe("Jan 4, 2027");
  expect(formatDate(at, "de", timeZone.value)).toBe("04.01.2027");
});
