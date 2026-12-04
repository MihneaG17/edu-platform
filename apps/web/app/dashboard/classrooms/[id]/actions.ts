'use server'

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { fetchLaravelApi } from "../../../../utils/api/server"

export async function createProblem(classroomId: string, formData: FormData) {
    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const description = (formData.get('description') as string | null)?.trim() ?? ''
    const difficulty = (formData.get('difficulty') as string | null) ?? 'easy'
    const rawTags = (formData.get('concept_tags') as string | null) ?? ''

    const publicInput = (formData.get('public_input') as string | null) ?? ''
    const publicOutput = (formData.get('public_output') as string | null) ?? ''
    const hiddenInput = (formData.get('hidden_input') as string | null) ?? ''
    const hiddenOutput = (formData.get('hidden_output') as string | null) ?? ''

    const conceptTags = rawTags.split(',').map((tag) => tag.trim()).filter(Boolean)

    const testCases = [{
        input_data: publicInput,
        expected_output: publicOutput,
        is_hidden: false,
        points_weight: 50,
    },]

    if (hiddenInput.trim() !== '' && hiddenOutput.trim() !== '') {
        testCases.push({
            input_data: hiddenInput,
            expected_output: hiddenOutput,
            is_hidden: true,
            points_weight: 50,
        })
    }

    try {
        await fetchLaravelApi(`/api/classrooms/${classroomId}/problems`, {
            method: 'POST',
            body: JSON.stringify({
                name,
                description,
                difficulty,
                concept_tags: conceptTags,
                test_cases: testCases,
            }),
        })
    } catch {
        redirect(
            `/dashboard/classrooms/${classroomId}?error=` +
            encodeURIComponent('Nu s-a putut crea problema. Verifică datele introduse.')
        )
    }

    revalidatePath(`/dashboard/classrooms/${classroomId}`)
    redirect(`/dashboard/classrooms/${classroomId}?success=` + encodeURIComponent('Problema a fost adaugata!'))
}