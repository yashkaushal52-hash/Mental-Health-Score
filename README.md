# Mental Health Score Predictor

An end-to-end Machine Learning web application that predicts a student's mental health score (0–10 scale) from demographic, social media usage, and daily routine inputs. Built with **Scikit-Learn**, **FastAPI**, and a responsive **HTML / CSS / Vanilla JavaScript** frontend.

---

## Features

- **End-to-End ML Pipeline:** Chains log transformation, feature scaling, ordinal encoding, one-hot encoding, and a Random Forest Regressor inside a single serialized Scikit-Learn `Pipeline`.
- **FastAPI Backend with Strict Validation:** Validates all 12 input features using Pydantic (`Field` bounds and `Literal` constraints) and serves real-time predictions via `POST /predict`.
- **Interactive 3-Step Frontend:** Built with zero frontend frameworks—features step-by-step client validation, FastAPI HTTP `422` error mapping, loading states, animated SVG score gauge, and provisional category bands (`Needs Attention`, `Moderate`, `Strong`).

---

## Project Structure

```text
Mental-Health-Score/
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── notebook/
│   ├── ML_project.ipynb
│   └── Student Social Media And Mental Health Impact.csv
├── main.py
├── Mental_Health_Model.pkl
├── requirements.txt
├── .gitignore
└── README.md