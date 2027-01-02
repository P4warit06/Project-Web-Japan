// Sample trips shown the first time the demo opens (and after "reset demo data").
import { yearsEarlier } from "@/features/dashboard/days";
import { todayIn } from "@/lib/time-zone";
import {
  STATE_VERSION,
  type BookingRec,
  type BudgetItemRec,
  type DemoState,
  type MediaRec,
  type MemoryRec,
  type PackingItemRec,
  type PaybackRec,
  type PlaceRec,
  type PlanItemRec,
  type TripRec,
  type WishRec,
} from "./data";

const at = (iso: string) => `${iso}:00.000Z`;

/** "YYYY-MM-DD", this many days after another day. */
const daysAfter = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/** `today` as "YYYY-MM-DD": the trip that is still to come is always about three weeks away, and one night in
 *  Kyoto was always a year ago today, so that the home page has something to look back on. */
export function createSeed(today = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone)): DemoState {
  // Real photos (CC0, credits in public/photos/CREDITS.md), served from the demo's own files.
  const photo = (
    id: string,
    tripId: string,
    memoryId: string | null,
    when: string,
    lovedBy: string[] = [],
    portrait = false,
  ): MediaRec => {
    const [w, h] = portrait ? [720, 960] : [960, 720];
    const base = `${import.meta.env.BASE_URL}photos/${id}`;
    return { id, tripId, memoryId, width: w, height: h, takenAt: at(when), createdAt: at(when), thumbUrl: `${base}-thumb.jpg`, fullUrl: `${base}.jpg`, lovedBy };
  };
  const both = ["alex", "sam"];

  const lastYear = yearsEarlier(today, 1);

  const trips: TripRec[] = [
    {
      id: "tokyo",
      title: "โตเกียว ครั้งหน้า",
      description: "ทริปต่อไปของเรา ยังอยู่ในแผน",
      startDate: daysAfter(today, 23),
      endDate: daysAfter(today, 27),
      coverMediaId: null,
      satangPer100Yen: 2150,
      createdAt: at("2026-04-20T09:00"),
    },
    {
      id: "kyoto",
      title: "เกียวโต ฤดูใบไม้ผลิ",
      description: "ดูซากุระด้วยกันครั้งแรก เดินช้าๆ กินมัทฉะ และหลงทางในซอยเล็กๆ",
      startDate: "2026-03-28",
      endDate: "2026-04-03",
      coverMediaId: "m-kyoto-1",
      satangPer100Yen: null,
      createdAt: at("2026-03-01T09:00"),
    },
    {
      id: "osaka",
      title: "โอซาก้า กินให้หนำ",
      description: "สามวันที่เดินไปกินไป ทาโกยากิ โอโคโนมิยากิ และไอศกรีมริมคลอง",
      startDate: "2025-11-14",
      endDate: "2025-11-16",
      coverMediaId: null,
      satangPer100Yen: null,
      createdAt: at("2025-10-20T09:00"),
    },
    {
      id: "hokkaido",
      title: "ฮอกไกโด หิมะแรก",
      description: null,
      startDate: "2025-01-10",
      endDate: null,
      coverMediaId: null,
      satangPer100Yen: null,
      createdAt: at("2024-12-20T09:00"),
    },
    {
      id: "gion",
      title: "แวะเกียวโตคืนเดียว",
      description: "ค้างแค่คืนเดียว แต่ได้เดินเล่นในกิออนจนดึก",
      startDate: lastYear,
      endDate: daysAfter(lastYear, 1),
      coverMediaId: null,
      satangPer100Yen: null,
      createdAt: at(`${daysAfter(lastYear, -14)}T09:00`),
    },
  ];

  const places: PlaceRec[] = [
    { id: "p-gion", tripId: "gion", name: "ย่านกิออน", address: "Gion, Higashiyama Ward, Kyoto", note: "สวยที่สุดตอนร้านปิดแล้ว", latitude: null, longitude: null, createdAt: at(`${daysAfter(lastYear, -14)}T10:00`) },
    { id: "p-asakusa", tripId: "tokyo", name: "วัดเซ็นโซจิ อาซากุสะ", address: "2-3-1 Asakusa, Taito City, Tokyo", note: null, latitude: 35.7148, longitude: 139.7967, createdAt: at("2026-04-20T10:00") },
    { id: "p-shibuya", tripId: "tokyo", name: "ห้าแยกชิบุยะ", address: "Shibuya, Tokyo", note: "อยากดูจากข้างบนตอนกลางคืน", latitude: 35.6595, longitude: 139.7005, createdAt: at("2026-04-20T10:05") },
    { id: "p-fushimi", tripId: "kyoto", name: "ศาลเจ้าฟูชิมิ อินาริ", address: "68 Fukakusa Yabunouchicho, Fushimi Ward, Kyoto", note: "ไปตอนเช้ามืด คนยังน้อย เดินขึ้นไปครึ่งทางก็พอ", latitude: 34.9671, longitude: 135.7727, createdAt: at("2026-03-01T10:00") },
    { id: "p-arashi", tripId: "kyoto", name: "อาราชิยาม่า", address: "Sagaogurayama Tabuchiyamacho, Ukyo Ward, Kyoto", note: "ป่าไผ่สวยกว่าในรูปเยอะ", latitude: 35.0094, longitude: 135.6668, createdAt: at("2026-03-01T10:05") },
    { id: "p-nishiki", tripId: "kyoto", name: "ตลาดนิชิกิ", address: null, note: null, latitude: null, longitude: null, createdAt: at("2026-03-01T10:10") },
    { id: "p-dotonbori", tripId: "osaka", name: "โดทงโบริ", address: "Dotonbori, Chuo Ward, Osaka", note: "ป้ายกูลิโกะตอนกลางคืนสวยมาก", latitude: 34.6687, longitude: 135.5013, createdAt: at("2025-10-20T10:00") },
    { id: "p-kuromon", tripId: "osaka", name: "ตลาดคุโรมง", address: null, note: "ไปตั้งแต่เช้า หอยเชลล์ย่างอร่อยที่สุด", latitude: null, longitude: null, createdAt: at("2025-10-20T10:05") },
    { id: "p-otaru", tripId: "hokkaido", name: "คลองโอตารุ", address: "Otaru, Hokkaido", note: null, latitude: 43.1976, longitude: 141.0036, createdAt: at("2024-12-20T10:00") },
  ];

  const memories: MemoryRec[] = [
    {
      id: "mem-kyoto-1", tripId: "kyoto", title: "เดินขึ้นภูเขาเสาโทริอิ",
      content: "ตื่นตั้งแต่ตีห้าเพื่อมาให้ทันแสงเช้า เสาสีแดงเรียงกันยาวสุดสายตา เราเดินขึ้นไปจนถึงจุดชมวิวแล้วนั่งพักกินขนมที่ซื้อมาจากร้านสะดวกซื้อ ไม่คิดเลยว่าจะมีความสุขกับอะไรง่ายๆ ขนาดนี้",
      happenedAt: at("2026-03-29T06:30"), mood: "happy", tags: ["kyoto", "shrine"],
      authorId: "sam", sides: [],
      createdAt: at("2026-03-29T20:00"),
    },
    {
      id: "mem-kyoto-2", tripId: "kyoto", title: "ซากุระริมแม่น้ำคาโมะ",
      content: "นั่งใต้ต้นซากุระริมแม่น้ำ ดื่มชาเขียวร้อนๆ ลมพัดกลีบดอกไม้ลงมาเต็มไปหมด เราไม่ได้พูดอะไรกันเลยเกือบครึ่งชั่วโมง แต่เป็นช่วงเวลาที่อยากจำไว้ที่สุดของทริปนี้",
      happenedAt: at("2026-03-31T16:10"), mood: "calm", tags: ["sakura", "kyoto"],
      authorId: "alex", sides: [{ userId: "sam", heart: true, content: "ฉันจำได้ว่ากลีบซากุระตกลงไปในแก้วชาของเธอ แล้วเธอก็ดื่มต่อหน้าตาเฉย ที่เงียบไปครึ่งชั่วโมงน่ะ จริงๆ แล้วฉันกลั้นหัวเราะอยู่" }],
      createdAt: at("2026-03-31T21:00"),
    },
    {
      id: "mem-kyoto-3", tripId: "kyoto", title: "หลงทางตอนกลางคืน",
      content: "เดินกลับโรงแรมผิดทางไปไกลมาก ขาแทบหมดแรง แต่ได้เจอร้านราเมงเล็กๆ ที่มีลุงเจ้าของร้านใจดี เลยกลายเป็นมื้อดึกที่อร่อยที่สุด",
      happenedAt: at("2026-04-01T21:45"), mood: "tired", tags: ["food"],
      authorId: "alex", sides: [{ userId: "sam", heart: false, content: "ลุงถามว่ามากันสองคนเหรอ แล้วแถมไข่ให้คนละฟอง" }],
      createdAt: at("2026-04-01T23:00"),
    },
    {
      id: "mem-osaka-1", tripId: "osaka", title: "ทาโกยากิร้อนๆ ริมคลอง",
      content: "ต่อคิวสิบห้านาทีแต่คุ้มมาก ทาโกยากิร้อนจนลวกลิ้น ยังหัวเราะกันไม่หยุด",
      happenedAt: at("2025-11-14T19:20"), mood: "excited", tags: ["food", "osaka"],
      authorId: "sam", sides: [{ userId: "alex", heart: true, content: null }],
      createdAt: at("2025-11-14T22:00"),
    },
    {
      id: "mem-osaka-2", tripId: "osaka", title: "วันสุดท้าย",
      content: "ไม่อยากกลับบ้านเลย นั่งมองแม่น้ำอยู่นานก่อนไปสนามบิน",
      happenedAt: at("2025-11-16T15:00"), mood: "sad", tags: [],
      authorId: "sam", sides: [],
      createdAt: at("2025-11-16T18:00"),
    },
    {
      id: "mem-hokkaido-1", tripId: "hokkaido", title: "หิมะแรกในชีวิต",
      content: "ยืนอ้าปากรับหิมะอยู่กลางถนนเหมือนเด็กๆ คนข้างๆ ถ่ายรูปเก็บไว้ตั้งสิบรูป",
      happenedAt: at("2025-01-10T18:00"), mood: "happy", tags: ["snow"],
      authorId: "alex", sides: [{ userId: "sam", heart: true, content: "สิบสองรูปต่างหาก และรูปที่ดีที่สุดคือรูปที่เบลอ" }],
      createdAt: at("2025-01-10T21:00"),
    },
    {
      id: "mem-gion-1", tripId: "gion", title: "กิออนตอนดึก",
      content: "ร้านปิดหมดแล้ว ทั้งถนนเหลือแค่เราสองคนกับตู้ไปรษณีย์สีแดงตรงหัวมุม เราเดินช้าๆ คุยกันว่าจะส่งโปสการ์ดหากันเองจากตรงนี้ แล้วก็หัวเราะ เพราะไม่มีใครพกแสตมป์มาเลย",
      happenedAt: at(`${lastYear}T21:40`), mood: "calm", tags: ["kyoto"],
      authorId: null, sides: [],
      createdAt: at(`${lastYear}T23:10`),
    },
  ];

  const media: MediaRec[] = [
    photo("m-kyoto-1", "kyoto", "mem-kyoto-1", "2026-03-29T06:40", both),
    photo("m-kyoto-2", "kyoto", "mem-kyoto-1", "2026-03-29T07:05"),
    photo("m-kyoto-3", "kyoto", "mem-kyoto-2", "2026-03-31T16:20", ["sam"], true),
    photo("m-kyoto-4", "kyoto", "mem-kyoto-2", "2026-03-31T17:00", ["alex"]),
    photo("m-kyoto-6", "kyoto", "mem-kyoto-3", "2026-04-01T22:00", both),
    photo("m-osaka-1", "osaka", "mem-osaka-1", "2025-11-14T19:30", ["alex"]),
    { ...photo("m-osaka-2", "osaka", null, "2025-11-15T12:00"), takenAt: null }, // as from a phone that leaves the date out
    photo("m-hokkaido-1", "hokkaido", "mem-hokkaido-1", "2025-01-10T18:10", both, true),
    photo("m-kyoto-5", "gion", "mem-gion-1", `${lastYear}T21:45`, ["sam"]),
  ];

  // `day` 0 is the first day of the trip, null is an idea without a day. One day is still empty.
  const dayOfTrip = (day: number) => daysAfter(today, 23 + day);
  const clock = (time: string | null) => {
    const [hours, minutes] = time?.split(":").map(Number) ?? [];
    return time ? hours * 60 + minutes : null;
  };
  const planned = (id: string, day: number | null, time: string | null, title: string, note: string | null = null, placeId: string | null = null): PlanItemRec => ({
    id, tripId: "tokyo", title, note, placeId, createdAt: at("2026-04-21T09:00"),
    day: day === null ? null : dayOfTrip(day),
    startsAt: clock(time),
  });
  const plan: PlanItemRec[] = [
    planned("plan-1", 0, "15:00", "นั่งรถไฟเข้าเมือง", "ซื้อบัตร Suica ที่สนามบินก่อนขึ้นรถ"),
    planned("plan-3", 0, "19:00", "ราเมงร้านเล็กหลังสถานี"),
    planned("plan-4", 1, "08:00", "เดินเล่นวัดเซ็นโซจิก่อนคนเยอะ", null, "p-asakusa"),
    planned("plan-5", 1, "12:30", "ข้าวหน้าเทมปุระ"),
    planned("plan-6", 1, null, "หาถ้วยชาที่ถนนคัปปะบาชิ", "เอาใบเล็กสองใบ สีไม่ต้องเหมือนกัน"),
    planned("plan-7", 2, "10:00", "กาแฟกับขนมปังที่ชิโมคิตาซาวะ"),
    planned("plan-8", 2, "19:00", "ห้าแยกชิบุยะตอนเปิดไฟ", null, "p-shibuya"),
    planned("plan-9", 4, "09:30", "ซื้อของฝากรอบสุดท้าย"),
    planned("plan-10", 4, "13:00", "ออกไปสนามบิน"),
    planned("plan-11", null, null, "นั่งรถไฟไปคามาคุระ ถ้าอากาศดี"),
    planned("plan-12", null, null, "แช่ออนเซ็นในเมือง"),
  ];

  // From when to when: a day of the trip and a time on the clock there.
  const booked = (id: string, kind: BookingRec["kind"], title: string, [day, time]: [number, string], end: [number, string] | null, more: Partial<BookingRec> = {}): BookingRec => ({
    number: null, address: null, note: null, ...more,
    id, tripId: "tokyo", kind, title, createdAt: at("2026-04-22T19:00"),
    day: dayOfTrip(day), startsAt: clock(time),
    endDay: end && dayOfTrip(end[0]), endsAt: end && clock(end[1]),
  });
  const bookings: BookingRec[] = [
    booked("book-1", "flight", "กรุงเทพฯ ไปโตเกียว", [0, "05:55"], [0, "14:05"], { number: "ABC123", note: "โหลดกระเป๋าได้คนละ 23 กิโล" }),
    booked("book-2", "hotel", "โรงแรมเล็กในอาซากุสะ", [0, "16:00"], [4, "10:00"], { number: "1234-5678", address: "Asakusa, Taito City, Tokyo", note: "ฝากกระเป๋าได้ก่อนเช็กอิน" }),
    booked("book-3", "entrance", "ชิบุยะสกาย", [2, "17:20"], null, { address: "Shibuya Scramble Square, Shibuya, Tokyo" }),
    booked("book-4", "flight", "โตเกียวกลับกรุงเทพฯ", [4, "16:40"], [4, "21:30"], { number: "ABC123" }),
  ];

  const packing: PackingItemRec[] = [
    { id: "pack-1", tripId: "tokyo", name: "พาสปอร์ต", carrierId: null, packed: true, createdAt: at("2026-04-21T20:00") },
    { id: "pack-2", tripId: "tokyo", name: "หัวแปลงปลั๊กญี่ปุ่น (ขาแบน 2 ขา)", carrierId: "sam", packed: true, createdAt: at("2026-04-21T20:01") },
    { id: "pack-3", tripId: "tokyo", name: "เงินเยน", carrierId: "alex", packed: false, createdAt: at("2026-04-21T20:02") },
    { id: "pack-4", tripId: "tokyo", name: "บัตร Suica ใบเดิมจากโอซาก้า", carrierId: null, packed: false, createdAt: at("2026-04-21T20:03") },
    { id: "pack-5", tripId: "tokyo", name: "ยาแก้แพ้", carrierId: "sam", packed: false, createdAt: at("2026-04-21T20:04") },
    { id: "pack-6", tripId: "tokyo", name: "กล้องฟิล์มกับฟิล์ม 3 ม้วน", carrierId: "alex", packed: false, createdAt: at("2026-04-21T20:05") },
    { id: "pack-7", tripId: "tokyo", name: "ร่มพับ", carrierId: null, packed: false, createdAt: at("2026-04-21T20:06") },
  ];

  const shared = { paidById: null, paidForId: null };
  const budget: BudgetItemRec[] = [
    { ...shared, id: "money-1", tripId: "tokyo", name: "ตั๋วเครื่องบินไปกลับ", category: "travel", currency: "THB", planned: 24_000_00, spent: 22_780_00, paidById: "alex", createdAt: at("2026-04-22T20:00") },
    { ...shared, id: "money-2", tripId: "tokyo", name: "รถไฟในโตเกียว", category: "travel", currency: "JPY", planned: 8_000, spent: null, createdAt: at("2026-04-22T20:01") },
    { ...shared, id: "money-3", tripId: "tokyo", name: "โรงแรมที่อาซากุสะ 4 คืน", category: "stay", currency: "JPY", planned: 60_000, spent: 57_600, paidById: "sam", createdAt: at("2026-04-22T20:02") },
    { ...shared, id: "money-4", tripId: "tokyo", name: "มื้อเย็นและขนมทุกวัน", category: "food", currency: "JPY", planned: 40_000, spent: null, createdAt: at("2026-04-22T20:03") },
    { ...shared, id: "money-5", tripId: "tokyo", name: "ขึ้นชิบุยะสกาย", category: "fun", currency: "JPY", planned: 5_000, spent: null, paidById: "sam", createdAt: at("2026-04-22T20:04") },
    { ...shared, id: "money-6", tripId: "tokyo", name: "ประกันเดินทาง", category: "other", currency: "THB", planned: null, spent: 780_50, paidById: "alex", createdAt: at("2026-04-22T20:05") },
  ];
  const paybacks: PaybackRec[] = [
    { id: "back-1", tripId: "tokyo", fromId: "sam", currency: "THB", amount: 2_000_00, createdAt: at("2026-04-25T09:00") },
  ];

  const wishes: WishRec[] = [
    { id: "wish-teshima", name: "พิพิธภัณฑ์ศิลปะเทชิมะ", address: "Karato, Teshima, Kagawa", note: "ทั้งห้องมีแค่หยดน้ำกับแสง ต้องจองล่วงหน้า", latitude: 34.4897, longitude: 134.0915, addedById: "sam", hearts: both, createdAt: at("2026-05-02T21:10") },
    { id: "wish-kinosaki", name: "คิโนซากิออนเซ็น", address: "Kinosaki, Toyooka, Hyogo", note: "ใส่ยูกาตะเดินไปแช่ให้ครบทั้งเจ็ดบ่อ", latitude: 35.6264, longitude: 134.813, addedById: "alex", hearts: both, createdAt: at("2026-04-25T20:00") },
    { id: "wish-ine", name: "หมู่บ้านบ้านเรืออิเนะ", address: "Ine, Yosa District, Kyoto", note: null, latitude: 35.6756, longitude: 135.2886, addedById: "sam", hearts: ["sam"], createdAt: at("2026-05-09T22:30") },
    { id: "wish-golden-gai", name: "ชินจูกุโกลเด้นไก", address: "Kabukicho, Shinjuku City, Tokyo", note: "หาบาร์ที่มีแค่หกที่นั่ง", latitude: 35.6941, longitude: 139.7047, addedById: "alex", hearts: ["alex"], createdAt: at("2026-05-11T19:45") },
  ];
  return { version: STATE_VERSION, trips, places, memories, media, plan, bookings, packing, budget, paybacks, wishes, bin: [] };
}
