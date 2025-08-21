### 📌 Project Description

**Belediye Site** is a comprehensive municipal request and management platform built with **React** and **Firebase**.
The system enables citizens to easily submit requests, complaints, and suggestions, while providing municipal employees (memur) and administrators (admin) with powerful tools to manage, track, and resolve these requests efficiently.

---

### 🎯 Purpose

The goal of this project is to create a transparent and user-friendly digital service for municipalities where:

* **Citizens** can directly communicate their needs, problems, and feedback.
* **Employees (Memur)** can manage incoming requests, update statuses, and collaborate with colleagues.
* **Administrators** can oversee the entire system, assign responsibilities, and track performance.

---

### 🚀 Features

#### For Citizens (Guest Users)

* Submit different types of requests such as **complaints, suggestions, support, environmental issues, infrastructure problems, transportation, emergency reports**, and more.
* Choose **priority level** (Low, Medium, High, Urgent) when creating a request.
* Automatically receive a **unique request ID (tracking number)** for follow-up.

#### For Employees (Memur Panel)

* View, filter, and search through all requests by **date, category, or priority**.
* Access detailed request information in a modal with:

  * Citizen details
  * Request description
  * Uploaded files (images, documents, etc.)
  * Status log with history of changes
  * Internal notes with author tracking
* Update the status of requests: **Pending, In Progress, Completed, Rejected**.
* Add extra files and respond to requests.
* Create new requests internally (e.g., technical issues, maintenance) with automatic unique IDs.

#### For Administrators (Admin Panel)

* Manage employees:

  * Assign or change **roles** (Admin / Employee).
  * Enable or disable accounts.
  * Send password reset links.
* View all citizen and employee-created requests.
* Change request statuses directly.
* Monitor which employee is assigned to which request.
* Export data to **CSV** for reporting and auditing.

---

### ⚙️ Tech Stack

* **Frontend**: React (with hooks & functional components)
* **Backend**: Firebase Firestore (real-time database)
* **Authentication**: Firebase Authentication (role-based access: citizen, employee, admin)
* **Storage**: Firebase Storage (file uploads for attachments)
* **Deployment**: Easily deployable to Firebase Hosting, Vercel, or Netlify

---

### 🛠️ Key Highlights

* **Role-based Authentication** → Different views and permissions for citizens, employees, and admins.
* **Dynamic Request Tracking** → Each request automatically generates a unique tracking number.
* **CSV Export** → For offline record-keeping and reporting.
* **Scalable Design** → Modular structure that can be extended with new request categories or features.
* **User-Friendly UI** → Clean, modern interface with modal-based details, soft edges, and responsive design.

---

### 📌 Future Improvements

* Integration with **SMS/Email notifications** for request updates.
* **Analytics dashboard** for admins (e.g., number of requests per category, response times).
* **Mobile application** (React Native / Flutter) for broader accessibility.
* Multi-language support (Turkish/English).

---

👉 This project demonstrates a **real-world application** for municipalities, showcasing how modern web technologies can be used to enhance public services and digital governance.

---

Tabii 👍 Sana kısa ve anlaşılır bir **README.md** taslağı yazayım. İngilizce olacak ve GitHub’dan projeyi indirip kurmak isteyenler için hızlı bir rehber olacak:

---


## 🚀 Getting Started

### 1. Clone the Repository
```bash
git clone https://github.com/MustafaOnurBayram/belediye-site.git
cd belediye-site
````

### 2. Install Dependencies

```bash
npm install
```

### 3. Setup Firebase

* Add your Firebase configuration values:


### 4. Run the Development Server

```bash
npm start
```

The app will be available at: [http://localhost:3000](http://localhost:3000)

---

## 📦 Build for Production

```bash
npm run build
```

