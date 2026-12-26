/**
 * Options colocated with the Add Lead form (/leads/new).
 *
 * These are reference/display lists only — they are not shared lib code
 * and nothing here is persisted unless the matching column exists (see
 * supabase/migrations/20261226-add-lead-parity.sql).
 */

/** All 64 districts of Bangladesh (static reference data). */
export const DISTRICTS: string[] = [
  "Bagerhat",
  "Bandarban",
  "Barguna",
  "Barishal",
  "Bhola",
  "Bogura",
  "Brahmanbaria",
  "Chandpur",
  "Chapainawabganj",
  "Chattogram",
  "Chuadanga",
  "Cumilla",
  "Cox's Bazar",
  "Dhaka",
  "Dinajpur",
  "Faridpur",
  "Feni",
  "Gaibandha",
  "Gazipur",
  "Gopalganj",
  "Habiganj",
  "Jamalpur",
  "Jashore",
  "Jhalokati",
  "Jhenaidah",
  "Joypurhat",
  "Khagrachari",
  "Khulna",
  "Kishoreganj",
  "Kurigram",
  "Kushtia",
  "Lakshmipur",
  "Lalmonirhat",
  "Madaripur",
  "Magura",
  "Manikganj",
  "Meherpur",
  "Moulvibazar",
  "Munshiganj",
  "Mymensingh",
  "Naogaon",
  "Narail",
  "Narayanganj",
  "Narsingdi",
  "Natore",
  "Netrokona",
  "Nilphamari",
  "Noakhali",
  "Pabna",
  "Panchagarh",
  "Patuakhali",
  "Pirojpur",
  "Rajbari",
  "Rajshahi",
  "Rangamati",
  "Rangpur",
  "Satkhira",
  "Shariatpur",
  "Sherpur",
  "Sirajganj",
  "Sunamganj",
  "Sylhet",
  "Tangail",
  "Thakurgaon",
];

/**
 * Qualification levels for the "Qualification Type" dropdown.
 * DataBrandix shows this as a free dropdown with no published list in the
 * rebuild spec, so these are the standard Bangladeshi levels.
 */
export const QUALIFICATION_TYPES: string[] = [
  "SSC / Equivalent",
  "HSC / Equivalent",
  "Diploma",
  "Bachelor's",
  "Master's",
];

/** "Quick add:" chips for the Special Note field (DataBrandix wording). */
export const SPECIAL_NOTE_CHIPS: string[] = [
  "WhatsApp only",
  "Do not call, WhatsApp first",
  "Call at the time the student asked",
  "Student will contact us again",
];
