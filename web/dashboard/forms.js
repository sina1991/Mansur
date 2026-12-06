import {escape as esc} from "./components.js";

function normalizedPlateDigits(value) {
  var map = {"۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9","٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9"};
  return String(value || "").replace(/[۰-۹٠-٩]/g, function (digit) { return map[digit]; });
}
function plateParts(value) {
  var normalized = normalizedPlateDigits(value).replace(/\s+/g, " ").trim();
  var match = normalized.match(/^(\d{3})\s*([^\d\s])\s*(\d{2})\s*(?:ایران\s*)?(\d{2})$/u);
  return match ? {three:match[1],letter:match[2],two:match[3],region:match[4]} : null;
}
export function formatPlate(value) {
  var parts = plateParts(value);
  return parts ? parts.three + " " + parts.letter + " " + parts.two + " ایران" + parts.region : value;
}
export function plateBadge(value) {
  var parts = plateParts(value);
  if (!parts) return '<bdi dir="ltr" class="plate-value">'+esc(value)+'</bdi>';
  return '<span class="plate-badge" dir="ltr"><span class="plate-main">'+parts.three+' '+parts.letter+' '+parts.two+'</span><span class="plate-region"><small>ایران</small><strong>'+parts.region+'</strong></span></span>';
}
export function composePlate(form) {
  var two = normalizedPlateDigits(form.elements.plate_two.value).trim();
  var letter = (form.elements.plate_letter.value || "ع").trim();
  var three = normalizedPlateDigits(form.elements.plate_three.value).trim();
  var region = normalizedPlateDigits(form.elements.plate_region.value).trim();
  if (!/^\d{2}$/.test(two) || !/^\d{3}$/.test(three) || !/^\d{2}$/.test(region) || !letter) {
    throw new Error("Enter the four plate parts: two-digit code, letter, three-digit code, and Iran code.");
  }
  return three + " " + letter + " " + two + " ایران" + region;
}
export function setPlate(form, value) {
  var parts = plateParts(value);
  if (!parts) return false;
  form.elements.plate_two.value = parts.two;
  form.elements.plate_letter.value = parts.letter;
  form.elements.plate_three.value = parts.three;
  form.elements.plate_region.value = parts.region;
  return true;
}
export function plateFieldsMarkup(defaults) {
  defaults=defaults||{};
  return '<div class="wide plate-fields"><label>Two-digit code<input name="plate_two" value="'+esc(defaults.two||"")+'" inputmode="numeric" maxlength="2" required></label>'+
    '<label>Letter<input name="plate_letter" value="'+esc(defaults.letter||"ع")+'" maxlength="1" required></label>'+
    '<label>Three-digit code<input name="plate_three" value="'+esc(defaults.three||"")+'" inputmode="numeric" maxlength="3" required></label>'+
    '<label>Iran code<input name="plate_region" value="'+esc(defaults.region||"")+'" inputmode="numeric" maxlength="2" required></label></div>';
}

export function table(headers, body, empty) {
  return '<div class="table-wrap"><table><thead><tr>' + headers.map(function (h) { return "<th>" + h + "</th>"; }).join("") +
    '</tr></thead><tbody>' + (body || '<tr><td class="empty" colspan="' + headers.length + '">' + (empty || "No records yet") + "</td></tr>") +
    "</tbody></table></div>";
}
