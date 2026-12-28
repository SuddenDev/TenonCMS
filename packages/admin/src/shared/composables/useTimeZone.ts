import { computed, ref } from "vue";
import { deviceTimeZone, validTimeZone } from "@/shared/timezones";

// The signed-in user's choice. `null` follows the device.
const preferred = ref<string | null>(null);
const timeZone = computed(() =>
  validTimeZone(preferred.value) ? preferred.value : deviceTimeZone(),
);

/** "Jan 5, 2027": the day of an instant in `locale`, in {@link useTimeZone}'s time zone. */
const formatDate = (date: string | number | Date, locale: string) =>
  new Date(date).toLocaleDateString(locale, { dateStyle: "medium", timeZone: timeZone.value });

/** The time zone dates are shown and entered in: the user's preference, else the device's. */
export function useTimeZone() {
  return { preferred, timeZone, formatDate };
}
