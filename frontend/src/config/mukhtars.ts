// English names are transliterations, review with the municipality before publishing.

// The mukhtars of Bshatfine for the timeline on the Municipality page, oldest
// first. `endYear` is null for a single known year and for the mukhtar in
// office (`present`). A null name is shown as "To be confirmed" (translated).
export type Mukhtar = {
  startYear: number;
  endYear: number | null;
  present: boolean;
  nameAr: string | null;
  nameEn: string | null;
};

export const MUKHTARS: readonly Mukhtar[] = [
  { startYear: 1906, endYear: null, present: false, nameAr: "الشيخ سليم حسين ضو", nameEn: "Shaykh Salim Hussein Daou" },
  { startYear: 1920, endYear: null, present: false, nameAr: "قاسم فارس جعفر", nameEn: "Kassem Fares Jaafar" },
  { startYear: 1926, endYear: 1934, present: false, nameAr: "سليم رافع فياض", nameEn: "Salim Rafeh Fayyad" },
  { startYear: 1934, endYear: 1955, present: false, nameAr: "سليمان علي فياض", nameEn: "Suleiman Ali Fayyad" },
  { startYear: 1955, endYear: 1977, present: false, nameAr: "أبو عزام فارس خليل ضو", nameEn: "Abu Azzam Fares Khalil Daou" },
  { startYear: 1977, endYear: 1987, present: false, nameAr: "أبو محمد حسين فياض", nameEn: "Abu Mohammad Hussein Fayyad" },
  { startYear: 1987, endYear: 1991, present: false, nameAr: "فريد أبو عكر", nameEn: "Farid Abou Akr" },
  { startYear: 1991, endYear: 1998, present: false, nameAr: "يوسف إزرافيل", nameEn: "Youssef Izrafil" },
  { startYear: 1998, endYear: 2004, present: false, nameAr: "الشيخ أبو زياد مهنا جعفر", nameEn: "Shaykh Abu Ziad Mohanna Jaafar" },
  { startYear: 2004, endYear: 2010, present: false, nameAr: "غانم رشيد ضو", nameEn: "Ghanem Rashid Daou" },
  { startYear: 2010, endYear: 2016, present: false, nameAr: "الشيخ أنور سلمان فياض", nameEn: "Shaykh Anwar Salman Fayyad" },
  { startYear: 2016, endYear: 2025, present: false, nameAr: "كمال جعفر", nameEn: "Kamal Jaafar" },
  { startYear: 2025, endYear: 2031, present: true, nameAr: "د. ناجي محمد ضو", nameEn: "Dr. Naji Mohamad Daou" },
];
