export interface PassportPreset {
  id: string;
  country: string;
  name: string;
  category: 'digital' | 'print' | 'visa';
  physicalMm?: { width: number; height: number };
  physicalInches?: { width: number; height: number };
  digitalPixels: { width: number; height: number };
  dpi: number;
  backgroundRequirement: string;
  defaultBgHex: string;
  faceCoverageRange: string;
  eyeLineRatioFromBottom: number; // ~0.56 - 0.69 of frame height
  crownRatioFromTop: number; // ~0.08 - 0.14
  chinRatioFromTop: number; // ~0.78 - 0.85
  minKb?: number;
  maxKb?: number;
  deliveryType: 'online-upload' | 'physical-print' | 'both';
  notes: string;
  officialSourceName: string;
  officialSourceUrl: string;
  lastVerifiedDate: string;
}

export const PASSPORT_PRESETS: PassportPreset[] = [
  {
    id: 'india-passport-seva-digital',
    country: 'India',
    name: 'Indian Passport Seva (Digital ICAO)',
    category: 'digital',
    physicalMm: { width: 35, height: 45 },
    digitalPixels: { width: 630, height: 810 },
    dpi: 300,
    backgroundRequirement: 'Plain white background with no shadows or patterns',
    defaultBgHex: '#ffffff',
    faceCoverageRange: '80% to 85% of frame (head and top shoulders)',
    eyeLineRatioFromBottom: 0.6,
    crownRatioFromTop: 0.1,
    chinRatioFromTop: 0.84,
    deliveryType: 'online-upload',
    notes:
      'Passport Seva specifies 630×810 pixels and an unaltered color photo taken against a white background. Follow your application’s current instructions for any file-size or format limits.',
    officialSourceName: 'Passport Seva photo guidelines (PDF)',
    officialSourceUrl: 'https://mportal.passportindia.gov.in/pdf/Guidelines_for_ICAO_Compliant_Photographs_for_Passport_Applications.pdf',
    lastVerifiedDate: '2026-12-05',
  },
  {
    id: 'india-passport-35x45-print',
    country: 'India',
    name: 'Indian Passport & Visa Print (35×45 mm)',
    category: 'print',
    physicalMm: { width: 35, height: 45 },
    digitalPixels: { width: 413, height: 531 },
    dpi: 300,
    backgroundRequirement: 'Plain white background, uniform lighting',
    defaultBgHex: '#ffffff',
    faceCoverageRange: '80% to 85% head and shoulders',
    eyeLineRatioFromBottom: 0.6,
    crownRatioFromTop: 0.1,
    chinRatioFromTop: 0.83,
    deliveryType: 'physical-print',
    notes:
      'Physical 35×45 mm print crop at 300 DPI (413×531 px). Suitable for 4×6 or A4 photo paper printing for physical PSK or visa appointments where printed copies are requested.',
    officialSourceName: 'Passport Seva Portal',
    officialSourceUrl: 'https://www.passportindia.gov.in/',
    lastVerifiedDate: '2026-11-23',
  },
  {
    id: 'india-oci-visa-2x2',
    country: 'India',
    name: 'Indian OCI Card & e-Visa (2×2 inch)',
    category: 'visa',
    physicalMm: { width: 51, height: 51 },
    physicalInches: { width: 2, height: 2 },
    digitalPixels: { width: 600, height: 600 },
    dpi: 300,
    backgroundRequirement: 'Plain light or white background without borders',
    defaultBgHex: '#ffffff',
    faceCoverageRange: '50% to 69% head height',
    eyeLineRatioFromBottom: 0.6,
    crownRatioFromTop: 0.12,
    chinRatioFromTop: 0.78,
    minKb: 10,
    maxKb: 500,
    deliveryType: 'online-upload',
    notes:
      'Square 2×2 inch (51×51 mm, 600×600 px at 300 DPI) still required by Indian OCI services and several Indian visa portals.',
    officialSourceName: 'Indian OCI Services Portal',
    officialSourceUrl: 'https://ociservices.gov.in/',
    lastVerifiedDate: '2026-11-23',
  },
  {
    id: 'us-passport-2x2',
    country: 'United States',
    name: 'US Passport & Visa (2×2 inch)',
    category: 'digital',
    physicalMm: { width: 51, height: 51 },
    physicalInches: { width: 2, height: 2 },
    digitalPixels: { width: 600, height: 600 },
    dpi: 300,
    backgroundRequirement: 'Plain white or off-white background',
    defaultBgHex: '#ffffff',
    faceCoverageRange: 'Head height 1 to 1-3/8 inches (50% to 69%)',
    eyeLineRatioFromBottom: 0.62,
    crownRatioFromTop: 0.12,
    chinRatioFromTop: 0.76,
    maxKb: 240,
    deliveryType: 'both',
    notes:
      'U.S. Department of State accepts digital square photos (minimum 600×600 px, up to 1200×1200 px, JPEG <= 240 KB) for online renewals and 2×2 inch glossy/matte prints for mail or in-person forms.',
    officialSourceName: 'U.S. Department of State',
    officialSourceUrl: 'https://travel.state.gov/content/travel/en/passports/how-apply/photos.html',
    lastVerifiedDate: '2026-11-23',
  },
  {
    id: 'uk-passport-35x45',
    country: 'United Kingdom',
    name: 'UK Passport (35×45 mm / 600×750 px)',
    category: 'digital',
    physicalMm: { width: 35, height: 45 },
    digitalPixels: { width: 600, height: 750 },
    dpi: 300,
    backgroundRequirement: 'Plain cream or light grey background',
    defaultBgHex: '#f2f2ef',
    faceCoverageRange: 'Crown to chin 29 mm to 34 mm on 45 mm print',
    eyeLineRatioFromBottom: 0.58,
    crownRatioFromTop: 0.12,
    chinRatioFromTop: 0.82,
    minKb: 50,
    maxKb: 10000,
    deliveryType: 'online-upload',
    notes:
      'GOV.UK digital applications require at least 600 px wide × 750 px tall (50 KB minimum, 10 MB maximum). Printed applications require 35×45 mm on cream or light grey paper.',
    officialSourceName: 'GOV.UK Passport Photo Guidance',
    officialSourceUrl: 'https://www.gov.uk/get-a-passport-photo',
    lastVerifiedDate: '2026-11-23',
  },
  {
    id: 'schengen-visa-35x45',
    country: 'Schengen Area',
    name: 'Schengen Visa (35×45 mm)',
    category: 'visa',
    physicalMm: { width: 35, height: 45 },
    digitalPixels: { width: 413, height: 531 },
    dpi: 300,
    backgroundRequirement: 'Light grey or plain white background',
    defaultBgHex: '#ffffff',
    faceCoverageRange: '70% to 80% of frame height (32 mm to 36 mm)',
    eyeLineRatioFromBottom: 0.58,
    crownRatioFromTop: 0.1,
    chinRatioFromTop: 0.84,
    deliveryType: 'physical-print',
    notes:
      'Standard biometric crop used by Germany, France, Italy, Spain, and Schengen VFS centres. Most Schengen consulates request printed 35×45 mm photographs at submission.',
    officialSourceName: 'European Commission / France-Visas',
    officialSourceUrl: 'https://france-visas.gouv.fr/',
    lastVerifiedDate: '2026-11-23',
  },
  {
    id: 'canada-passport-50x70',
    country: 'Canada',
    name: 'Canada Passport (50×70 mm)',
    category: 'print',
    physicalMm: { width: 50, height: 70 },
    physicalInches: { width: 2, height: 2.75 },
    digitalPixels: { width: 591, height: 827 },
    dpi: 300,
    backgroundRequirement: 'Plain white or light-colored background',
    defaultBgHex: '#ffffff',
    faceCoverageRange: 'Chin to crown 31 mm to 36 mm (44% to 51%)',
    eyeLineRatioFromBottom: 0.58,
    crownRatioFromTop: 0.16,
    chinRatioFromTop: 0.67,
    deliveryType: 'physical-print',
    notes:
      'IRCC paper passport applications require 50×70 mm physical dimensions. Note that Canadian rules require commercial photographer details stamped on the back for paper applications.',
    officialSourceName: 'Government of Canada (IRCC)',
    officialSourceUrl:
      'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html',
    lastVerifiedDate: '2026-11-23',
  },
  {
    id: 'australia-passport-35x45',
    country: 'Australia',
    name: 'Australia Passport (35×45 mm)',
    category: 'print',
    physicalMm: { width: 35, height: 45 },
    digitalPixels: { width: 413, height: 531 },
    dpi: 300,
    backgroundRequirement: 'Plain white or light grey background',
    defaultBgHex: '#ffffff',
    faceCoverageRange: 'Chin to crown 32 mm to 36 mm',
    eyeLineRatioFromBottom: 0.58,
    crownRatioFromTop: 0.1,
    chinRatioFromTop: 0.84,
    deliveryType: 'both',
    notes:
      'Australian Passport Office specifies 35–40 mm width by 45–50 mm height (default 35×45 mm) with 32–36 mm head height.',
    officialSourceName: 'Australian Passport Office',
    officialSourceUrl:
      'https://www.passports.gov.au/getting-passport-how-it-works/photo-requirements',
    lastVerifiedDate: '2026-11-23',
  },
];
