import PDFDocument from 'pdfkit';

export function generateAcknowledgementSlipPdf(application) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc
      .fontSize(11)
      .fillColor('#64748b')
      .text('DAFFODIL INTERNATIONAL UNIVERSITY', { align: 'center' });
    doc
      .fontSize(18)
      .fillColor('#15345b')
      .text('DIU Nest — Hall Seat Application Acknowledgement', { align: 'center' });
    doc.moveDown(0.5);
    doc
      .fontSize(10)
      .fillColor('#2563eb')
      .text(application.cycleName || 'Residential Seat Allocation Cycle', { align: 'center' });

    doc.moveDown(1);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#cbd5e1').stroke();
    doc.moveDown(1);

    // Key Details
    const addRow = (label, value) => {
      doc
        .fontSize(10)
        .fillColor('#475569')
        .text(`${label}: `, { continued: true, width: 170 })
        .fillColor('#0f172a')
        .text(String(value ?? 'N/A'));
      doc.moveDown(0.35);
    };

    addRow('Application Number', application.appNumber);
    addRow('Current Status', application.status);
    addRow('Submitted At (UTC)', application.submissionDate || new Date().toISOString());
    doc.moveDown(0.5);

    doc.fontSize(12).fillColor('#15345b').text('Student Details');
    doc.moveDown(0.35);
    addRow('Full Name', application.studentName);
    addRow('Student ID', application.studentId);
    addRow('Department', application.deptShort || application.department);
    addRow('Batch / Semester', `${application.batch || '-'} / ${application.semester || '-'}`);
    addRow('CGPA', application.cgpa);
    doc.moveDown(0.5);

    doc.fontSize(12).fillColor('#15345b').text('Preferences & Claims');
    doc.moveDown(0.35);
    const prefsText = (application.hallPreferences || [])
      .map((p, idx) => `${idx + 1}. ${p.hallName || p.hallId} (${p.roomType || application.roomType})`)
      .join(' | ');
    addRow('Hall Preferences', prefsText || 'None');
    addRow('Room Type', application.roomType);
    addRow('Special Category', application.specialCategory || 'none');
    if (application.specialCategoryNotes) {
      addRow('Claim Justification', application.specialCategoryNotes);
    }
    doc.moveDown(0.5);

    doc.fontSize(12).fillColor('#15345b').text('Uploaded Documents');
    doc.moveDown(0.35);
    const docs = application.documents || [];
    if (docs.length === 0) {
      doc.fontSize(10).fillColor('#64748b').text('No documents attached.');
    } else {
      docs.forEach((d, idx) => {
        doc
          .fontSize(10)
          .fillColor('#0f172a')
          .text(`${idx + 1}. ${d.docType} — ${d.verificationStatus || 'pending'} (${d.mimeType})`);
      });
    }

    doc.moveDown(1.5);
    doc
      .fontSize(9)
      .fillColor('#64748b')
      .text(
        'This is a system-generated acknowledgement slip from DIU Nest. Keep your Application Number for future reference.',
        { align: 'center' }
      );

    doc.end();
  });
}
