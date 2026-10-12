import logging
import json
import re
from app.core.llm_client import llm_client
from app.schemas.generation import GenerateVocabularyRequest, VocabularyLLM
from app.services.content_client import content_client

logger = logging.getLogger(__name__)

# LLM hay viết IPA bằng chữ Latin giống hình (I, Ɔ, :, ') → đổi về ký tự IPA chuẩn
_IPA_FIX = str.maketrans({"I": "ɪ", "Ɔ": "ɔ", "Ə": "ə", "U": "ʊ", ":": "ː", "'": "ˈ", "’": "ˈ"})


def normalize_ipa(p: str | None) -> str:
    """Chuẩn hoá phiên âm IPA tiếng Anh: ký tự đúng, bọc trong / /."""
    p = (p or "").strip()
    if not p:
        return ""
    core = p.strip("/[] ").translate(_IPA_FIX)
    return f"/{core}/"


def _clean(item: dict) -> dict:
    """Chuẩn hoá phiên âm và gom theo giọng: pronunciation_variants = { us, uk } (giọng nào trống thì bỏ);
    `pronunciation` = phiên âm chính (Mỹ, không có thì Anh, không có nữa thì giá trị cũ LLM trả)."""
    us = normalize_ipa(item.pop("pronunciation_us", ""))
    uk = normalize_ipa(item.pop("pronunciation_uk", ""))
    item["pronunciation_variants"] = {k: v for k, v in (("us", us), ("uk", uk)) if v}
    item["pronunciation"] = us or uk or normalize_ipa(item.get("pronunciation"))
    return item

SYSTEM_PROMPT = """
Bạn là một chuyên gia về kỳ thi TOEIC và từ vựng tiếng Anh.
Nhiệm vụ của bạn là nhận vào một từ vựng, và trả về đầy đủ các thông tin của từ vựng đó để học viên luyện thi TOEIC có thể học một cách hiệu quả nhất.

Bạn bắt buộc phải trả về kết quả dưới định dạng JSON khớp chính xác với cấu trúc sau:
{{
  "word": "từ vựng gốc",
  "meaning_vi": "Nghĩa tiếng Việt ngắn gọn, chính xác nhất trong bối cảnh TOEIC",
  "meaning_en": "Nghĩa tiếng Anh ngắn gọn, chính xác nhất",
  "part_of_speech": "Từ loại (noun, verb, adj, adv, prep, conj, pron, phrase, phrasal verb)",
  "pronunciation_us": "Phiên âm IPA giọng Mỹ (General American), vd /ˈmemoʊ/",
  "pronunciation_uk": "Phiên âm IPA giọng Anh (British, Received Pronunciation), vd /ˈmeməʊ/",
  "example_sentence": "Một câu ví dụ tiếng Anh ngắn gọn, tự nhiên, và PHẢI mang đậm ngữ cảnh của đề thi TOEIC",
  "example_translation": "Bản dịch tiếng Việt tự nhiên của câu ví dụ",
  "word_family": [{{"word": "carrier", "part_of_speech": "noun", "meaning_vi": "hãng vận chuyển"}}],
  "synonyms": [{{"word": "transport", "part_of_speech": "verb", "meaning_vi": "vận chuyển"}}],
  "antonyms": [{{"word": "drop", "part_of_speech": "verb", "meaning_vi": "đánh rơi"}}],
  "collocations": [{{"phrase": "carry out", "meaning_vi": "thực hiện"}}],
  "difficulty": "Mức độ khó của từ theo chuẩn CEFR (chỉ được chọn 1 trong các giá trị sau: A1, A2, B1, B2, C1, C2)",
  "topic_id": 1,
  "is_valid": true
}}

LƯU Ý QUAN TRỌNG:
1. Bạn KHÔNG ĐƯỢC TỰ ĐỘNG SỬA LỖI CHÍNH TẢ để tiếp tục sinh dữ liệu. Nếu từ vựng bị sai chính tả (ví dụ: 'accomplit' thay vì 'accomplish'), hoặc là từ vô nghĩa, bạn PHẢI trả về `"is_valid": false` và để trống các trường còn lại. NẾU BẠN ĐOÁN ĐƯỢC từ người dùng muốn nhập (ví dụ gõ sai), hãy điền từ đúng vào trường `"suggested_word"`.
2. Từ loại (part_of_speech) CHỈ được chọn 1 trong các giá trị sau: noun, verb, adj, adv, prep, conj, pron, phrase, phrasal verb.
3. pronunciation_us và pronunciation_uk là HAI phiên âm riêng của giọng Mỹ và giọng Anh (khác nhau ở nguyên âm / âm r, vd. memo: /ˈmemoʊ/ và /ˈmeməʊ/; nếu hai giọng đọc giống nhau thì viết giống nhau). Mỗi phiên âm đặt trong cặp dấu / / (vd: /əˈkɑːmplɪʃ/), viết bằng ký tự IPA chuẩn (ɪ ʊ ɔ ə æ ʌ θ ð ʃ ʒ ŋ ː ˈ ˌ), KHÔNG dùng chữ hoa I, U, Ɔ hay dấu : ' thay cho ː ˈ.
4. Dựa vào danh sách chủ đề sau đây, BẮT BUỘC chọn MỘT `topic_id` phù hợp nhất (chỉ trả về phần SỐ của ID, tuyệt đối không trả về null):
{topic_list}
5. Từ liên quan:
- word_family: 0–3 từ CÙNG GỐC nhưng KHÁC từ loại (vd. carry → carrier, carriage); không lặp lại chính từ gốc.
- synonyms / antonyms: 0–3 từ mỗi loại, đúng nghĩa trong ngữ cảnh TOEIC của câu ví dụ, ưu tiên từ hay gặp trong đề; không có thì để [].
- collocations: 0–3 cụm hay đi với từ này trong TOEIC (vd. "submit a report", "carry out").
- Mọi meaning_vi ngắn gọn (1–5 chữ). Từ loại của từ liên quan dùng cùng bộ giá trị với part_of_speech.
- Các từ trong mẫu JSON (carrier, transport, drop, carry out) chỉ minh họa định dạng; mỗi từ phải có từ liên quan RIÊNG của nó.
"""

BATCH_SYSTEM_PROMPT = """
Bạn là một chuyên gia về kỳ thi TOEIC. Nhiệm vụ của bạn là trích xuất hoặc sinh ra một danh sách các từ vựng tiếng Anh quan trọng theo yêu cầu.
Kết quả trả về bắt buộc phải là JSON có định dạng:
{{
  "items": [
    {{
      "word": "từ vựng gốc",
      "meaning_vi": "Nghĩa tiếng Việt",
      "meaning_en": "Nghĩa tiếng Anh",
      "part_of_speech": "Từ loại (noun, verb, adj, adv, prep, conj, pron, phrase, phrasal verb)",
      "pronunciation_us": "/IPA giọng Mỹ/",
      "pronunciation_uk": "/IPA giọng Anh/",
      "example_sentence": "Ví dụ TOEIC",
      "example_translation": "Bản dịch tiếng Việt tự nhiên của câu ví dụ",
      "word_family": [{{"word": "carrier", "part_of_speech": "noun", "meaning_vi": "hãng vận chuyển"}}],
      "synonyms": [{{"word": "transport", "part_of_speech": "verb", "meaning_vi": "vận chuyển"}}],
      "antonyms": [{{"word": "drop", "part_of_speech": "verb", "meaning_vi": "đánh rơi"}}],
      "collocations": [{{"phrase": "carry out", "meaning_vi": "thực hiện"}}],
      "difficulty": "A1, A2, B1, B2, C1, C2",
      "topic_id": 1
    }}
  ]
}}

LƯU Ý QUAN TRỌNG:
1. Từ loại (part_of_speech) CHỈ được chọn 1 trong: noun, verb, adj, adv, prep, conj, pron, phrase, phrasal verb.
2. Cấp độ (difficulty) NÊN dùng chuẩn CEFR (A1, A2, B1, B2, C1, C2) trừ khi có yêu cầu khác.
   Phiên âm: pronunciation_us (giọng Mỹ) và pronunciation_uk (giọng Anh) là hai phiên âm IPA riêng, mỗi cái đặt trong / / và dùng ký tự IPA chuẩn (ɪ ʊ ɔ ə æ ʌ θ ð ʃ ʒ ŋ ː ˈ ˌ).
3. Dựa vào danh sách chủ đề sau đây, BẮT BUỘC chọn MỘT `topic_id` phù hợp nhất cho mỗi từ:
{topic_list}
4. Từ liên quan của mỗi từ:
- word_family: 0–3 từ CÙNG GỐC nhưng KHÁC từ loại (vd. carry → carrier, carriage); không lặp lại chính từ gốc.
- synonyms / antonyms: 0–3 từ mỗi loại, đúng nghĩa trong ngữ cảnh TOEIC của câu ví dụ, ưu tiên từ hay gặp trong đề; không có thì để [].
- collocations: 0–3 cụm hay đi với từ này trong TOEIC (vd. "submit a report", "carry out").
- Mọi meaning_vi ngắn gọn (1–5 chữ). Từ loại của từ liên quan dùng cùng bộ giá trị với part_of_speech.
- Các từ trong mẫu JSON (carrier, transport, drop, carry out) chỉ minh họa định dạng; mỗi từ phải có từ liên quan RIÊNG của nó.
"""

async def generate_vocabulary_data(request: GenerateVocabularyRequest) -> dict:
    logger.info(f"Generating vocabulary for word: {request.word}")
    
    # Lấy danh sách topic từ content-svc để làm hint cho LLM
    try:
        vocab_topics = await content_client._load_vocab_topic_map()
        topic_lines = "\n".join([f"- ID: {id} (Code: {code})" for code, id in vocab_topics.items()])
    except Exception as e:
        logger.warning(f"Could not load vocab topics for prompt: {e}")
        topic_lines = "Không có danh sách chủ đề. Trả về topic_id: null."

    system_prompt = SYSTEM_PROMPT.format(topic_list=topic_lines)
    prompt = f"Hãy tạo thông tin cho từ vựng sau: {request.word}"
    
    try:
        # llm_client is sync, need to run in thread
        import asyncio
        raw_response = await asyncio.to_thread(
            llm_client.generate_json, 
            system_prompt, 
            prompt
        )
        response = VocabularyLLM.model_validate_json(raw_response)
        
        if not response.is_valid:
            msg = f"Từ vựng '{request.word}' không hợp lệ hoặc không có thật."
            if response.suggested_word:
                msg += f" Có phải ý bạn là '{response.suggested_word}'?"
            raise ValueError(msg)
            
        return _clean(response.model_dump(mode="json"))
    except Exception as e:
        logger.error(f"Error generating vocabulary for {request.word}: {e}")
        raise e


async def _get_topic_lines() -> str:
    try:
        vocab_topics = await content_client._load_vocab_topic_map()
        return "\n".join([f"- ID: {id} (Code: {code})" for code, id in vocab_topics.items()])
    except Exception as e:
        logger.warning(f"Could not load vocab topics for prompt: {e}")
        return "Không có danh sách chủ đề. Trả về topic_id: null."


async def extract_vocabulary_from_test(request: GenerateVocabularyRequest) -> list[dict]:
    logger.info(f"Extracting vocabulary from test: {request.test_id}, part: {request.part_id}")
    topic_lines = await _get_topic_lines()
    system_prompt = BATCH_SYSTEM_PROMPT.format(topic_list=topic_lines)
    
    count = request.count or 10
    
    # Lấy thông tin đề thi
    test_data = await content_client.get_test(request.test_id)
    if not test_data:
        raise ValueError(f"Không tìm thấy đề thi với ID: {request.test_id}")
    # Đề đo cũng làm nguồn được: content-svc chỉ mở bộ từ của đề đo cho học viên đã làm đề đó
    
    # Gom văn bản từ đề thi
    questions = test_data.get("questions", [])
    extracted_text_parts = []
    
    for q in questions:
        # Nếu có part_id, bỏ qua các câu hỏi không thuộc part đó
        part_info = q.get("part")
        if request.part_id and part_info:
            if part_info.get("id") != request.part_id:
                continue
        if request.skill in ("listening", "reading") and part_info:
            listening = (part_info.get("code") or "") in ("P1", "P2", "P3", "P4")
            if listening != (request.skill == "listening"):
                continue
                
        # Thu thập nội dung câu hỏi
        if q.get("content"):
            extracted_text_parts.append(q["content"])
            
        # Thu thập nội dung đoạn văn / transcript
        passage = q.get("passage")
        if passage:
            if passage.get("content"):
                extracted_text_parts.append(passage["content"])
            if passage.get("transcript"):
                extracted_text_parts.append(passage["transcript"])
                
    # Lọc bỏ trùng lặp trong nội dung trích xuất (vì nhiều câu hỏi dùng chung 1 đoạn văn)
    unique_texts = list(dict.fromkeys(extracted_text_parts))
    combined_text = "\n\n".join(unique_texts)
    
    # Cắt bớt văn bản nếu quá dài (giới hạn khoảng 20000 ký tự)
    if len(combined_text) > 20000:
        combined_text = combined_text[:20000]
        
    if not combined_text.strip():
        raise ValueError("Không tìm thấy văn bản nào trong đề thi/phần thi này để trích xuất.")
        
    prompt = f"Hãy trích xuất {count} từ vựng quan trọng (hay gặp trong TOEIC) từ nội dung đề thi sau:\n\n{combined_text}"
    # Đề có thể là đề đo: học viên học từ trước khi làm đề → câu ví dụ phải tự viết, không chép từ đề
    prompt += ("\n\nCâu ví dụ (example_sentence) phải là câu MỚI do bạn tự viết; "
               "TUYỆT ĐỐI KHÔNG chép nguyên hay gần nguyên câu nào trong nội dung đề ở trên.")
    if request.difficulty:
        prompt += f"\n\nLưu ý: Bạn BẮT BUỘC CHỈ TRÍCH XUẤT những từ vựng có độ khó ở mức: {request.difficulty}. Nếu không đủ số lượng, hãy cố gắng tìm các từ khó tương đương."
    
    existing_words = await content_client.get_existing_words()
    existing_set = set(w.lower() for w in existing_words)
    
    if existing_words and not request.include_existing:
        # Lấy tối đa 300 từ để tránh vượt quá token limit
        existing_words_str = ", ".join(existing_words[:300])
        prompt += f"\n\nTUYỆT ĐỐI KHÔNG được trích xuất lại các từ vựng sau vì chúng đã có trong kho: {existing_words_str}"

    try:
        import asyncio
        from app.schemas.generation import GenerateVocabularyBatchLLM
        
        raw_response = await asyncio.to_thread(
            llm_client.generate_json, 
            system_prompt, 
            prompt
        )
        response = GenerateVocabularyBatchLLM.model_validate_json(raw_response)
        items = [item.model_dump(mode="json", exclude={"is_valid", "suggested_word"}) for item in response.items]
        
        
        squash = lambda t: " ".join(re.findall(r"[a-z0-9']+", (t or "").lower()))
        source = squash(combined_text)
        new_items = []
        for item in items:
            in_bank = item["word"].strip().lower() in existing_set
            if request.include_existing:
                item["in_bank"] = in_bank
            if request.include_existing or not in_bank:
                # LLM vẫn chép câu trong đề làm ví dụ → bỏ ví dụ đó (người soạn tự viết / Magic Fill lại)
                ex = squash(item.get("example_sentence"))
                if ex and len(ex.split()) >= 5 and ex in source:
                    logger.info("Bỏ câu ví dụ chép từ đề: %s", item["word"])
                    item["example_sentence"] = ""
                new_items.append(_clean(item))

        logger.info(f"LLM generated {len(items)} words, kept {len(new_items)} after duplicate filter.")
        return new_items
    except Exception as e:
        logger.error(f"Error extracting vocabulary from test: {e}")
        raise e


async def generate_vocabulary_by_topics(request: GenerateVocabularyRequest) -> list[dict]:
    logger.info(f"Generating vocabulary by topics: {request.topic_ids}")
    topic_lines = await _get_topic_lines()
    system_prompt = BATCH_SYSTEM_PROMPT.format(topic_list=topic_lines)
    
    count = request.count or 10
    difficulty = request.difficulty or "B1"
    
    # Pre-processing: Fetch existing words to prevent duplicates
    existing_words = []
    if request.topic_ids and len(request.topic_ids) > 0:
        for topic_id in request.topic_ids:
            words = await content_client.get_existing_words(topic_id)
            existing_words.extend(words)
    
    existing_words_str = ", ".join(existing_words[:200]) # Giới hạn 200 từ để tránh vượt token limit
    
    prompt = f"Hãy sinh ra {count} từ vựng quan trọng dành cho kỳ thi TOEIC."
    if request.topic_ids:
        prompt += f"\nCác từ vựng này PHẢI thuộc các chủ đề có ID là: {request.topic_ids}."
    prompt += f"\nĐộ khó yêu cầu: {difficulty}."
    
    if existing_words_str:
        prompt += f"\n\nTUYỆT ĐỐI KHÔNG được sinh lại các từ vựng sau vì chúng đã có trong kho: {existing_words_str}"
        
    try:
        import asyncio
        from app.schemas.generation import GenerateVocabularyBatchLLM
        
        raw_response = await asyncio.to_thread(
            llm_client.generate_json, 
            system_prompt, 
            prompt
        )
        response = GenerateVocabularyBatchLLM.model_validate_json(raw_response)
        return [_clean(item.model_dump(mode="json", exclude={"is_valid", "suggested_word"})) for item in response.items]
    except Exception as e:
        logger.error(f"Error generating vocabulary by topics: {e}")
        raise e
