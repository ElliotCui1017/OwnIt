# Language support in OwnIt V1.9

Use the **English / 简体中文** menu in the header. **Interface language** controls navigation, forms, sharing previews, status labels, evidence types, priority and stopping guidance. **Learning language** controls the language requested for new Agentaus maps, explanations, questions and feedback. The two settings are independent, and a new workspace starts with English for both. Changing either preference performs no model request.

| Capability | Status |
| --- | --- |
| English and Simplified Chinese interface and standalone demo | Supported. The standalone demo uses saved and preset interactions and needs no API key. |
| English AI output | Supported. Agentaus supplies all runtime AI output. |
| Chinese source and Chinese answer with English AI output | Verified in one end-to-end synthetic case with real Agentaus. The model produced an English analysis, tutor explanation and assessed feedback with original Chinese evidence. |
| Chinese source and English tutoring | Verified in one synthetic tutoring case. |
| Chinese AI analysis, tutoring and feedback | Experimental. Choose **Simplified Chinese (experimental)** explicitly. The sharing preview displays the selected learning language and the experimental status. |

Material language comes from the text you bring. You can ask about a term or sentence in either interface language using **Help me understand → Unpack a term or sentence**. Paste the original wording, then add your question. The tutor uses the selected learning language and shows the original sentence it relied on. Preparing the question happens locally. The only model action is the existing tutor request, which requires a sharing preview.

Source text, answers, quotations and existing generated work remain in their original language. Local status labels follow the interface language. Locally written assessment safeguards follow the learning language. When a Chinese model response is unusable, you can choose English in the recovery message. Your drafts stay available when you open a new preview. A rejected response supplies no learning evidence. [Validation and open limits](BILINGUAL-VALIDATION.md)
