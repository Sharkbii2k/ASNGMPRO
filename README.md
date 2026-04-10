# ASN Tool GM

Web tool full code for:
- PDF to IMG
- PDF to EXCEL
- PACKING
- HISTORY

## Features
- Xianxia-inspired dark UI with separate tabs for each function
- PDF rendered to high-resolution PNG, full A4 proportion
- Classification into CPT / OP / GP based on Line No
- ZIP export for images
- Excel export with 3 sheets: CPT, OP, GP
- Beautiful Excel formatting with grouped sections per ASN
- Packing manager for single codes and pair codes
- MongoDB Atlas persistence if `MONGODB_URI` is provided
- Local JSON fallback if MongoDB is not configured
- Sequential batch processing suitable for Render Free

## Deploy to Render
1. Upload this whole folder to GitHub.
2. Create a new **Web Service** on Render.
3. Build command:
   npm install
4. Start command:
   npm start
5. Add environment variable if you want persistent cloud storage:
   - `MONGODB_URI` = your MongoDB Atlas connection string
6. Optional:
   - `BASE_URL` = your Render URL

## Run locally
```bash
npm install
npm start
```
Open `http://localhost:3000`

## Packing import format
### Single code import
Columns:
- item
- rev
- packing

### Pair code import
Columns:
- item1
- rev1
- item2
- rev2
- packing

## Notes
- PDF processing is sequential to reduce memory usage.
- Images are exported as PNG inside ZIP folders: CPT / OP / GP.
- Excel file contains separate CPT / OP / GP sheets.
