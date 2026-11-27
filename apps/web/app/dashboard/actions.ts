'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { fetchLaravelApi } from '../../utils/api/server'

export async function createClassroom(formData: FormData) {
    const name = (formData.get('name') as string | null)?.trim() ?? ''

    if (name.length < 2) {
        redirect('/dashboard?error=' + encodeURIComponent('Numele clasei trebuie să aibă minim 2 caractere.'))
    }

    try {
        await fetchLaravelApi('/api/classrooms', {
            method: 'POST',
            body: JSON.stringify({ name }),
        })
    } catch {
        redirect('/dashboard?error=' + encodeURIComponent('Nu s-a putut crea clasa.'))
    }

    revalidatePath('/dashboard')
    redirect('/dashboard?success=' + encodeURIComponent('Clasa a fost creată.'))
}

export async function joinClassroom(formData: FormData) {
    const inviteCode = (formData.get('invite_code') as string | null)?.trim() ?? ''

    if (!inviteCode) {
        redirect('/dashboard?error=' + encodeURIComponent('Introdu un cod de invitație.'))
    }

    try {
        await fetchLaravelApi('/api/classrooms/join', {
            method: 'POST',
            body: JSON.stringify({ invite_code: inviteCode }),
        })
    } catch {
        redirect('/dashboard?error=' + encodeURIComponent('Cod de invitație invalid.'))
    }

    revalidatePath('/dashboard')
    redirect('/dashboard?success=' + encodeURIComponent('Te-ai înscris cu succes în clasă!'))
}