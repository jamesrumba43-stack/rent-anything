export const NEPAL_PROVINCES = [
  { name: "Koshi Province", districts: ["Bhojpur", "Dhankuta", "Ilam", "Jhapa", "Khotang", "Morang", "Okhaldhunga", "Panchthar", "Sankhuwasabha", "Solukhumbu", "Sunsari", "Taplejung", "Terhathum", "Udayapur"] },
  { name: "Madhesh Province", districts: ["Bara", "Dhanusha", "Mahottari", "Parsa", "Rautahat", "Saptari", "Sarlahi", "Siraha"] },
  { name: "Bagmati Province", districts: ["Bhaktapur", "Chitwan", "Dhading", "Dolakha", "Kathmandu", "Kavrepalanchok", "Lalitpur", "Makwanpur", "Nuwakot", "Ramechhap", "Rasuwa", "Sindhuli", "Sindhupalchok"] },
  { name: "Gandaki Province", districts: ["Baglung", "Gorkha", "Kaski", "Lamjung", "Manang", "Mustang", "Myagdi", "Nawalpur", "Parbat", "Syangja", "Tanahun"] },
  { name: "Lumbini Province", districts: ["Arghakhanchi", "Banke", "Bardiya", "Dang", "Gulmi", "Kapilvastu", "Palpa", "Pyuthan", "Rolpa", "Rupandehi", "Rukum East", "Nawalparasi West"] },
  { name: "Karnali Province", districts: ["Dailekh", "Dolpa", "Humla", "Jajarkot", "Jumla", "Kalikot", "Mugu", "Salyan", "Surkhet", "Rukum West"] },
  { name: "Sudurpashchim Province", districts: ["Achham", "Baitadi", "Bajhang", "Bajura", "Dadeldhura", "Darchula", "Doti", "Kailali", "Kanchanpur"] }
];

export const ALL_NEPAL_DISTRICTS = NEPAL_PROVINCES.flatMap(p => p.districts);

export function findProvinceForDistrict(district: string): string {
  return NEPAL_PROVINCES.find(p => p.districts.includes(district))?.name || "";
}

export function getCitiesForDistrict(district: string): string[] {
  return district ? [district] : [];
}
