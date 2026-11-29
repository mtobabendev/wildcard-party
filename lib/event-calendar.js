const stamp=v=>new Date(v).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
const escapeText=v=>String(v??'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'')
function fold(line){
 const lines=[];let current='',bytes=0
 for(const ch of line){const n=Buffer.byteLength(ch);if(bytes+n>75){lines.push(current);current=' ';bytes=1}current+=ch;bytes+=n}
 lines.push(current);return lines.join('\r\n')
}
export function calendarEntry(e){
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//WildCard DEV//WildCard Party//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:'+e.id+'@party.wildcarddev.com','DTSTAMP:'+stamp(e.updatedAt),'DTSTART:'+stamp(e.startsAt),'DTEND:'+stamp(e.endsAt),'SEQUENCE:'+e.revision,'STATUS:'+(e.cancelled?'CANCELLED':'CONFIRMED'),'SUMMARY:'+escapeText(e.title),'DESCRIPTION:'+escapeText(e.description),'LOCATION:'+escapeText(e.location),'END:VEVENT','END:VCALENDAR'].map(fold).join('\r\n')+'\r\n'
}
