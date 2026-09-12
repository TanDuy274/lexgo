import logging
import json
from app.core.llm_client import llm_client
from app.schemas.generation import GenerateVocabularyRequest, VocabularyLLM
from app.services.content_client import content_client

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """
Bạn là một chuyên gia về kỳ thi TOEIC và từ vựng tiếng Anh.
Nhiệm vụ của bạn là nhận vào một từ vựng, và trả về đầy đủ các thông tin của từ vựng đó để học viên luyện thi TOEIC có thể học một cách hiệu quả nhất.

Bạn bắt buộc phải trả về kết quả dưới định dạng JSON khớp chính xác với cấu trúc sau:
{{
  "word": "từ vựng gốc",
  "meaning_vi": "Nghĩa tiếng Việt ngắn gọn, chính xác nhất trong bối cảnh TOEIC",
  "meaning_en": "Nghĩa tiếng Anh ngắn gọn, chính xác nhất",
  "part_of_speech": "Từ loại (noun, verb, adj, adv, prep, conj, pron)",
  "pronunciation": "Phiên âm IPA chuẩn",
  "example_sentence": "Một câu ví dụ tiếng Anh ngắn gọn, tự nhiên, và PHẢI mang đậm ngữ cảnh của đề thi TOEIC",
  "difficulty": "Mức độ khó của từ (chỉ được chọn 1 trong 3: easy, medium, hard)",
  "topic_id": 1,
  "is_valid": true
}}

LƯU Ý QUAN TRỌNG:
1. Bạn KHÔNG ĐƯỢC TỰ ĐỘNG SỬA LỖI CHÍNH TẢ để tiếp tục sinh dữ liệu. Nếu từ vựng bị sai chính tả (ví dụ: 'accomplit' thay vì 'accomplish'), hoặc là từ vô nghĩa, bạn PHẢI trả về `"is_valid": false` và để trống các trường còn lại. NẾU BẠN ĐOÁN ĐƯỢC từ người dùng muốn nhập (ví dụ gõ sai), hãy điền từ đúng vào trường `"suggested_word"`.
2. Từ loại (part_of_speech) CHỈ được chọn 1 trong các giá trị sau: noun, verb, adj, adv, prep, conj, pron.
3. pronunciation phải được đặt trong cặp dấu / / (vd: /əˈkɒmplɪʃ/).
4. Dựa vào danh sách chủ đề sau đây, BẮT BUỘC chọn MỘT `topic_id` phù hợp nhất (chỉ trả về phần SỐ của ID, tuyệt đối không trả về null):
{topic_list}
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
            
        return response.model_dump(mode="json")
    except Exception as e:
        logger.error(f"Error generating vocabulary for {request.word}: {e}")
        raise e
