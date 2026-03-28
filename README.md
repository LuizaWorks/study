# StudyRecall PRO

Aplicativo completo de estudos com Firebase, flashcards, quizzes, Pomodoro, agenda, metas e gamificação.

---

## 🔥 CONFIGURAR FIREBASE (obrigatório)

1. Acesse https://console.firebase.google.com
2. Clique em **"Adicionar projeto"** e siga os passos
3. No projeto criado, clique em **"Adicionar app"** → escolha **Web** (ícone `</>`)
4. Dê um nome e clique em **"Registrar app"**
5. Copie o objeto `firebaseConfig` que aparece
6. Abra o arquivo `index.html` e procure este trecho:

```javascript
const firebaseConfig = {
  apiKey: "SUA_API_KEY",
  authDomain: "SEU_PROJETO.firebaseapp.com",
  ...
};
```

7. Substitua pelos valores do seu projeto

---

## ✅ Ativar serviços no Firebase Console

### Authentication
- Vá em **Authentication → Sign-in method**
- Ative **Email/senha**

### Firestore Database
- Vá em **Firestore Database → Criar banco de dados**
- Escolha **Modo de produção** ou **Modo de teste** (para desenvolvimento)
- Selecione a região mais próxima (ex: `southamerica-east1`)

### Regras de segurança (Firestore)
Cole estas regras em **Firestore → Regras**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

---

## 📁 Estrutura de arquivos

```
studyrecall/
├── index.html        ← HTML principal (coloque seu firebaseConfig aqui)
├── css/
│   └── style.css     ← Todo o CSS
├── js/
│   └── script.js     ← Toda a lógica JS + Firebase
└── README.md
```

---

## 🚀 Como rodar

Não precisa de servidor Node nem build. Basta hospedar os arquivos em qualquer hospedagem estática:

- **Firebase Hosting** (recomendado): `firebase deploy`
- **Netlify**: arraste a pasta para netlify.com/drop
- **Vercel**: conecte o repositório
- **GitHub Pages**: suba para um repositório e ative Pages
- **Localmente**: use Live Server no VS Code ou `python -m http.server`

> ⚠️ Não abra o `index.html` diretamente como arquivo (`file://`), pois o Firebase não funciona sem HTTPS ou localhost.

---

## ✨ Funcionalidades

| Funcionalidade | Descrição |
|---|---|
| 🔐 Autenticação | Login, cadastro, recuperar senha, logout |
| 📊 Dashboard | Estatísticas reais, gráficos, metas do dia, tarefas próximas |
| 🧠 Estudar | Flashcards, Quiz, Revisão, Difíceis, Treino Rápido, Modo Prova |
| ➕ Conteúdo | CRUD de Disciplinas, Flashcards, Quizzes e Anotações |
| 🍅 Pomodoro | Timer com foco/pausa, histórico, sessões registradas |
| 📅 Agenda | Tarefas com urgência, tipo, disciplina, datas |
| 🏆 Metas | Metas diárias e semanais, XP, níveis, conquistas |
| 📈 Histórico | Gráficos por período, export CSV e JSON |
| 👤 Perfil | Nome, curso, semestre, estatísticas |
| ⚙️ Configurações | Temas, cores, sons, TTS, backup |

---

## 🎨 Temas disponíveis

- 🌙 Escuro / ☀️ Claro
- Cores: Roxo, Azul, Verde, Laranja, Rosa, Ciano

---

Desenvolvido com HTML + CSS + JavaScript puro + Firebase SDK v10
