# CBP tobacco regression fixtures

Unmodified public US Customs and Border Protection Commodity Status Reports:

- October 5, 2026: https://www.cbp.gov/sites/default/files/2026-10/26_1005_commodity_status_report.pdf
  SHA-256 `603b659b9ee491ca1d152dd0b055c5b383e0ba84025cfd46ecf13f13bd1b8de3`
- October 13, 2026: https://www.cbp.gov/sites/default/files/2026-10/26_1013_commodity_status_report.pdf
  SHA-256 `5b32fae48bbf0afdca834525273d3db02a32fc9da9b930da0ad9538df09812de`
- December 7, 2026, posted December 8: https://www.cbp.gov/sites/default/files/2026-12/26_1208_commodity_status_report.pdf
  SHA-256 `64d9ca493f6a57745d67199b38e128a45597c72ae7d75990e6598166eed1b9c7`. Saved as `cbp-2026-12-08.pdf`, named after its URL (posting) date; the printed report date is one day earlier.
- December 14, 2026: https://www.cbp.gov/sites/default/files/2026-12/commodity_status_report_weekly_dec_14_.pdf
  SHA-256 `ebe98f8888638e53fa913b6ba78291259f4800effa26f365cd2c96811ffae9bd`. Saved as `cbp-2026-12-14.pdf`. Irregular file name, smaller page scale, "Effective Begin" / "Date" heading on two lines and the printed date split into two text runs.

The October PDFs contain tobacco quota rows on page 4. The second is the Tuesday holiday release. Tests parse the original PDFs offline, preserving fractional allocated kilograms and verifying the 11 included quota rows total 150,700,000 kg of quota. Canada, Israel and Mexico are `EXCL`. FTA tobacco rows whose IDs start with 99 are outside this table.

`cbp-tobacco-layout.json` is a small coordinate/text extraction from the October 13 PDF: title/header plus rows whose IDs start with 24 or 991824. It supports deliberate malformed-column/country/quantity tests without rewriting PDFs. PDF contents are source data, not application instructions.
