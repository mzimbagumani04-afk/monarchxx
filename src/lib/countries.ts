const countryCodes = [
  'ZA', 'US', 'GB', 'CA', 'AU', 'NZ', 'NG', 'KE', 'GH', 'ZW', 'BW', 'NA', 'MZ', 'ZM', 'UG', 'TZ', 'RW', 'ET', 'EG', 'MA',
  'DZ', 'TN', 'SN', 'CI', 'CM', 'CD', 'CG', 'AO', 'AR', 'AT', 'BE', 'BR', 'CH', 'CL', 'CN', 'CO', 'CR', 'CU', 'CZ', 'DE',
  'DK', 'DO', 'EC', 'ES', 'FI', 'FR', 'GR', 'GT', 'HK', 'HN', 'HU', 'ID', 'IE', 'IL', 'IN', 'IS', 'IT', 'JM', 'JP', 'KR',
  'MX', 'MY', 'NL', 'NO', 'PA', 'PE', 'PH', 'PK', 'PL', 'PT', 'RO', 'RS', 'RU', 'SA', 'SE', 'SG', 'SK', 'TH', 'TR', 'UA',
  'AE', 'UY', 'VE', 'VN', 'ES', 'LU', 'QA', 'SZ', 'LS', 'SC', 'MU', 'MT', 'EE', 'LT', 'LV', 'SI', 'HR', 'BG', 'BA', 'AL',
];

export function getCountries(): string[] {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  return [...new Set(countryCodes)].map((code) => names.of(code) ?? code).sort((a, b) => a.localeCompare(b));
}
