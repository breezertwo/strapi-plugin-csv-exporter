# Strapi Plugin CSV Exporter

A highly configurable Strapi plugin that allows you to export your content types as CSV files with drag-and-drop interface for column management.

<p align="center">
  <a href="https://www.npmjs.com/package/strapi-plugin-csv-exporter">
    <img src="https://img.shields.io/npm/v/strapi-plugin-csv-exporter?style=flat-square&color=blue" alt="NPM Version" />
  </a>
  <a href="https://github.com/strapi/strapi">
    <img src="https://img.shields.io/badge/strapi-v5.0.0+-green?style=flat-square" alt="Strapi Version" />
  </a>
  <a href="https://github.com/breezertwo/strapi-plugin-csv-exporter/blob/main/LICENSE">
    <img src="https://img.shields.io/npm/l/strapi-plugin-csv-exporter?style=flat-square" alt="License" />
  </a>
</p>

## ✨ Features

- **Easy CSV Export**: Export your Strapi collections to CSV format
- **Interactive Table Preview**: View your data before export in the Admin Panel
- **Flexible Configuration**: Configure which content types, collumns & relations are available for export
- **Repeatable Components**: Export component fields and their relations, optionally with one row per entry
- **Default Column Order**: Define the initial order of columns, relations & custom columns in the config
- **Drag & Drop Column Reordering**: Reorder columns for both table display and CSV output in the Admin Panel
- **i18n Support**: Export your content types based on your configured locales
- **Permissions**: Enable for selected useres only and respects current user permissions per field & locale
- **Custom Filtering**: Apply optional filters as you would do with Strapi Document API

<img src="https://i.postimg.cc/85fbvXK6/screenshot.png" alt="Strapi Plugin CSV Exporter screenshot" width="1000">

## 📦 Installation

```bash
npm install strapi-plugin-csv-exporter
```

## 🚀 Quick Start

1. **Install the plugin**

2. **Enable the plugin** in your `config/plugins.ts`:

```javascript
module.exports = {
  'csv-exporter': {
    enabled: true,
  },
};
```

3. **Create** `config/csv-exporter.ts` in your Strapi project:

```javascript
// for strapi tsconfig
//  "module": "CommonJS",
//  "moduleResolution": "Node",
// use
//
// import type { CSVExporterPlugin } from "strapi-plugin-csv-exporter/dist/server/src";
//
// for
//  "module": "Node16",
//  "moduleResolution": "Node16",
import type { CSVExporterPlugin } from "strapi-plugin-csv-exporter/strapi-server";

module.exports = (): CSVExporterPlugin => ({
  // Content type specific configurations
  config: {
    // Configuration for articles content type
    'api::article.article': {
      // Label shown in the dropdown
      dropdownLabel: 'Published articles',

      // Columns to export
      columns: ['title', 'createdAt'],

      // Relations & components as column (optional)
      // A single configured column is exported under the relation's own name (e.g. "author").
      // Configuring multiple columns splits them into one cell per column (e.g. "author:name", "author:id").
      // Multiple related records are combined into comma-separated lists (e.g. "author:name": "John, Jane", "author:id": "1, 2").
      // Lists preserve record order; missing values leave empty positions.
      // Nested relations are also exported under their own name. If that name is already taken by another
      // column or relation, the full path is used instead (e.g. "author:image").
      relation: {
        author: {
          column: ['name', 'id'],
        }
      },

      // Write one row per entry of a repeatable component or to-many relation instead of joining them (optional).
      // See "One row per entry" below
      expand: undefined, // default, e.g. 'author'

      // Default column order (optional). Accepts columns, relations and custom columns by the name they are exported under.
      // A relation with multiple columns can be placed as a whole ("author") or per column ("author:name").
      // Columns that are not listed are added at the end.
      order: ['title', 'author', 'createdAt'],

      // Filters to apply to the query (optional)
      filter: {
        title: {
          $contains: 'Hello',
        },
      },

      // Status (draft or published, optional)
      status: 'published', // defaults to draft if not provided

      // Custom columns to add to the table
      customColumns: {
        'customColumnName': { // This will be used as collumn title
          // item contains the element containing all columns and relations to build a custom column
          column: (item) => `custom string result with id: ${item.id}`
        }
      }

    },
  },
  // Optional: Fields to globally ignore in exports
  ignore: [], // default
  // Optional: Exclude fields marked `private: true` in the content type schema from exports.
  // Password fields are always excluded regardless of this setting
  excludePrivateFields: false, // default
  // Optional: Global date formatting for all fields that are a valid ISO Date
  dateFormat: 'dd.MM.yyyy HH:mm', // default
  // Optional: Formatting for date-only fields
  dateOnlyFormat: 'dd.MM.yyyy', // default
  // Optional: Formatting for time-only fields
  timeFormat: 'HH:mm', // default
  // Optional: Set a *global* IANA time zone identifier or UTC offset (e.g. 'Europe/Berlin' or '+02:00'). Per default, the current timezone of the client will be used to format timestamps. If no timezone can be determined, default will be UTC+00:00)
  timeZone: '+00:00', // default
  // Optional: Protect against CSV injection by prefixing values that a spreadsheet would
  // evaluate as a formula (values starting with =, +, -, @, tab or CR) with a single quote.
  // Plain numbers (-5, +3.2) are left untouched
  escapeFormulas: true, // default
  // Optional: Prefix the file with a UTF-8 byte order mark, to not assume
  // local ANSI code page and mangle umlauts, accents and other non-ASCII characters
  bom: true, // default
  // Optional: How many rows are fetched per database round trip while exporting
  batchSize: 500, // default
  // Optional: Hard cap on exported rows. Unlimited when not set
  maxRows: undefined, // default
});
```

4. **Build and restart** your Strapi application

5. **Add Permission** Enable your users to use the plugin in the permissions settings

### One row per entry

Repeatable components and to-many relations are joined into one cell by default. Set `expand` to the name of
one of them to write a row for each of its entries instead:

```javascript
'api::crime.crime': {
  columns: ['identifier', 'date'],
  relation: {
    victims: {
      column: ['name', 'age'],
      relation: {
        weapon: {
          column: ['name'],
        },
      },
    },
  },
  expand: 'victims',
},
```

| Identifier | Date       | Victims:name | Victims:age | Weapon |
| ---------- | ---------- | ------------ | ----------- | ------ |
| 001        | 03.08.2026 | victim-a     | 31          | knife  |
| 001        | 03.08.2026 | victim-b     | 44          | fists  |

- Without any entries, one row with empty cells is written
- Custom columns are called once per row, with `item.victims` being the single entry, or `null` if there is none
- `maxRows` limits the written rows, while the preview in the Admin Panel pages and counts by content type entry

## 🔒 Permissions

For a user to export a collection set up the following permissions:

1. **CSV Exporter → Usage** permission, which grants access to the plugin itself
2. **Content Manager read** permissions are applied like in the list and edit views

## 🖥️ Usage

### Accessing the Plugin

1. Navigate to **CSV Exporter** in your side bar panel
2. The plugin interface will load with your configured content types in the dropdown

### Using the Interface

#### 1. Select Content Type

- Use the dropdown to select which content type to export
- The table shows a preview of your data

#### 2. Manage Columns

**Reorder Columns:**

- Drag and drop column items to reorder them
- The table and CSV export will use this new order

**Delete Columns:**

- Click the ❌ button on any column to remove it
- Deleted columns won't appear in the table or CSV export

#### 3. Download CSV

- Click the "Download" button to generate and download your CSV
- Format: `{content-type}-export-{dd_MM_yyyy_HH_mm}.csv`

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE.md) file for details.

If you find this plugin helpful, please consider:

---

- ⭐ **Starring** the repository
- 🐛 **Reporting** bugs and issues
- 🤝 **Contributing** to the project
- 💡 **Suggesting** new features
- 📣 **Sharing** with others who might benefit
