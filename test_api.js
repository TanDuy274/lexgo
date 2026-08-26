fetch("http://localhost:3003/attempts/f4d0b86f-5022-44c2-86b8-70af7d4eeb5c", {
  headers: { "x-user-id": "f7d0c166-31fc-467f-9a2e-3a75c1c5cdcf" }
})
.then(r => r.json())
.then(data => console.log(JSON.stringify(data.scores)))
.catch(e => console.error(e));
